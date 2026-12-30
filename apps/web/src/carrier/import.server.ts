import { and, between, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	plan as planTable,
	policyDetail,
	snapshotAgent,
} from "@/db/schema";
import type { AgentListRow } from "./agent-list";
import type {
	AgentListImportPayload,
	ChosenAgent,
	NapImportPayload,
	PoliciesIssuedImportPayload,
	SaveChoicesPayload,
} from "./import-inputs";
import {
	type EarlierPull,
	type FrozenMonth,
	type NapRowKey,
	planNapImport,
	type Seat,
} from "./import-plan";
import type { NapProduct } from "./nap";
import type { CoverageWindow, ReportType } from "./report";

/** d1 binds at most 100 parameters per query; nap_row's nine columns make ten rows the ceiling */
const ROWS_PER_STATEMENT = 10;

/** the same 100 over a two-column row — an agent code with its name, a plan code with its own */
const PAIRS_PER_STATEMENT = 50;

/**
 * the agent rows for every new code the staged files name, name only: the agent list that follows
 * in the same save sets the dates, and a save with no agent list in it has none to set.
 * conflict-do-nothing so a save re-run after a failure partway leaves a row already there exactly
 * as it stands.
 */
export async function addChosenAgents(
	db: Db,
	agents: ChosenAgent[],
): Promise<number> {
	return rowsWritten(
		db,
		chunk(agents, PAIRS_PER_STATEMENT).map((part) =>
			db
				.insert(agent)
				.values(part)
				.onConflictDoNothing()
				.returning({ agentCode: agent.agentCode }),
		),
	);
}

/**
 * the plan rows for every product the pull sells that no plan claims, under the carrier's own
 * contract type code and full name. conflict-do-nothing as above, and with a second reason: the
 * short name on a plan she already has is the unit's own, and no carrier file is allowed to
 * rewrite it.
 */
export async function addChosenPlans(
	db: Db,
	products: NapProduct[],
): Promise<number> {
	return rowsWritten(
		db,
		chunk(products, PAIRS_PER_STATEMENT).map((part) =>
			db
				.insert(planTable)
				.values(
					part.map(({ contractTypeCode, fullName }) => ({
						napCode: contractTypeCode,
						fullName,
					})),
				)
				.onConflictDoNothing()
				.returning({ napCode: planTable.napCode }),
		),
	);
}

/** what the draft's new agents and plans added, each counting the rows that were not already there */
export interface ChoicesSaved {
	agentsAdded: number;
	plansAdded: number;
}

/**
 * the new agents and the new plans, in their own request before the files are sent. they go first
 * so that each import that follows already sees them and names only what she left out; they go
 * *separately* because d1 takes 50 queries in one worker invocation on the free plan, and a
 * first-run pull spends them on its own rows.
 */
export async function saveChoices(
	db: Db,
	choices: SaveChoicesPayload,
): Promise<ChoicesSaved> {
	const agentsAdded = await addChosenAgents(db, choices.agents);
	const plansAdded = await addChosenPlans(db, choices.plans);
	return { agentsAdded, plansAdded };
}

/**
 * how many rows a conflict-do-nothing insert actually wrote: the returning clause names the rows
 * that landed and skips the ones a conflict kept, so counting them is what tells a first save from
 * a re-run. an empty list writes nothing: drizzle's batch takes a non-empty list
 */
async function rowsWritten<T extends BatchItem<"sqlite">>(
	db: Db,
	statements: T[],
): Promise<number> {
	const [first, ...rest] = statements;
	if (!first) return 0;
	const written = await db.batch([first, ...rest]);
	return written.flat().length;
}

export type NapImportResult =
	| { ok: false; reason: "stale-pull"; pullDate: string; newest: string }
	| {
			ok: true;
			snapshotId: string;
			coverage: CoverageWindow;
			/** the policy numbers that moved, each named once however many of its rows did */
			applied: { added: string[]; updated: string[]; removed: string[] };
			frozen: FrozenMonth[];
			unknownAgentCodes: string[];
			/** file products no plan claims — named for the um's *Add as plan*, never inserted */
			unclaimedProducts: NapProduct[];
	  };

/**
 * stores one NAP pull: the file decides nothing here, `planNapImport` does, and this applies what
 * it returns. a refusal writes nothing at all — the snapshot row is part of the plan's outcome,
 * not a receipt for the upload (spec/import.md §Ingest is an event).
 */
export async function importNap(
	db: Db,
	payload: NapImportPayload,
	importedBy: string,
	importedAt: Date,
): Promise<NapImportResult> {
	const { coverage } = payload.header;
	const existing = await snapshotIdOf(db, "NAP", payload.header);
	const [stored, roster, earlier, claimed] = await db.batch([
		storedNapRows(db, coverage),
		rosterRows(db),
		earlierPullRows(db, existing),
		db.select({ napCode: planTable.napCode }).from(planTable),
	]);

	const plan = planNapImport({
		coverage,
		rows: payload.rows,
		seats: roster,
		stored,
		earlier: asEarlierPulls(earlier),
	});
	if (!plan.ok) return plan;

	const snapshotId = existing ?? crypto.randomUUID();
	const written = [...plan.add, ...plan.update].map((row) => ({
		...row,
		snapshotId,
	}));
	await db.batch([
		// the snapshot goes first: the rows below carry its id as a foreign key
		snapshotUpsert(db, "NAP", snapshotId, payload.header, {
			importedBy,
			importedAt,
		}),
		// a re-import may speak for a different set of codes, so the old set goes rather than merges
		db.delete(snapshotAgent).where(eq(snapshotAgent.snapshotId, snapshotId)),
		...chunk(plan.coveredAgentCodes).map((codes) =>
			db
				.insert(snapshotAgent)
				.values(codes.map((agentCode) => ({ snapshotId, agentCode }))),
		),
		...chunk(plan.remove).map((keys) =>
			db.delete(napRow).where(or(...keys.map(matches))),
		),
		// added and updated rows take one statement shape: a retried request repeats it harmlessly
		...chunk(written).map((rows) =>
			db
				.insert(napRow)
				.values(rows)
				.onConflictDoUpdate({
					target: [napRow.policyNumber, napRow.transactionDate],
					set: REPLACES_KEPT_COLUMNS,
				}),
		),
	]);

	return {
		ok: true,
		snapshotId,
		coverage,
		applied: {
			added: policyNumbers(plan.add),
			updated: policyNumbers(plan.update),
			removed: policyNumbers(plan.remove),
		},
		frozen: plan.frozen,
		unknownAgentCodes: plan.unknownAgentCodes,
		unclaimedProducts: unclaimed(payload.products, claimed),
	};
}

export interface PoliciesIssuedImportResult {
	snapshotId: string;
	coverage: CoverageWindow;
	/** how many policies the file contributed figures for */
	stored: number;
}

/**
 * stores one Policies Issued pull. no planner and no freeze rules: the report carries no agent
 * code, so it speaks for nobody and gets no `snapshot_agent` rows, and it reaches a minority of
 * the book, so a policy absent from a later pull is no evidence and its figures stay
 * (spec/import.md §POLICIES ISSUED REPORT).
 */
export async function importPoliciesIssued(
	db: Db,
	payload: PoliciesIssuedImportPayload,
	importedBy: string,
	importedAt: Date,
): Promise<PoliciesIssuedImportResult> {
	const { coverage } = payload.header;
	const existing = await snapshotIdOf(db, "POLICIES_ISSUED", payload.header);
	const snapshotId = existing ?? crypto.randomUUID();
	await db.batch([
		snapshotUpsert(db, "POLICIES_ISSUED", snapshotId, payload.header, {
			importedBy,
			importedAt,
		}),
		...chunk(payload.rows).map((rows) =>
			db
				.insert(policyDetail)
				.values(rows.map((row) => ({ ...row, snapshotId })))
				.onConflictDoUpdate({
					target: policyDetail.policyNumber,
					set: {
						modalPremium: sql`excluded.modal_premium`,
						sumAssured: sql`excluded.sum_assured`,
						snapshotId: sql`excluded.snapshot_id`,
					},
				}),
		),
	]);
	return { snapshotId, coverage, stored: payload.rows.length };
}

/** one seat's dates as this file moved them; a column whose stored date still stands is absent */
export interface SeatDatesChanged {
	agentCode: string;
	appointmentDate?: { from: string | null; to: string };
	terminationDate?: { from: string | null; to: string | null };
}

export type AgentListImportResult =
	| { ok: false; reason: "stale-pull"; pullDate: string; newest: string }
	| {
			ok: true;
			snapshotId: string;
			coverage: CoverageWindow;
			/** the seats whose stored dates this file moved, and what each moved from */
			updated: SeatDatesChanged[];
			/** file codes the roster has no row for — named for the um, as the nap ingest does */
			unknownAgentCodes: string[];
	  };

/**
 * stores one Agent List pull: it fills appointment and termination dates onto the agent rows the
 * roster already holds and does nothing else. it never creates a seat and never closes one
 * — a seat absent from the file is not terminated, absence is not an event (spec/import.md
 * §Roster). a refusal writes nothing at all, the snapshot row included, as the nap ingest's does.
 */
export async function importAgentList(
	db: Db,
	payload: AgentListImportPayload,
	importedBy: string,
	importedAt: Date,
): Promise<AgentListImportResult> {
	const [roster, [newest]] = await db.batch([
		rosterRows(db),
		newestAgentListPull(db),
	]);

	// a re-import of the newest pull is not older than itself, so it still lands
	const pullDate = payload.header.coverage.to;
	if (newest && pullDate < newest.coverageTo) {
		return {
			ok: false,
			reason: "stale-pull",
			pullDate,
			newest: newest.coverageTo,
		};
	}

	const existing = await snapshotIdOf(db, "AGENT_LIST", payload.header);
	const stored = new Map(roster.map((seat) => [seat.agentCode, seat]));

	const rows = lastRowPerCode(payload.rows);
	const unknownAgentCodes: string[] = [];
	const changed: Array<{ dates: ResolvedDates; change: SeatDatesChanged }> = [];
	for (const row of rows) {
		const seat = stored.get(row.agentCode);
		if (!seat) {
			unknownAgentCodes.push(row.agentCode);
			continue;
		}
		const dates = resolveDates(seat, row);
		const change = moved(seat, dates);
		if (change) changed.push({ dates, change });
	}

	const snapshotId = existing ?? crypto.randomUUID();
	await db.batch([
		// the snapshot goes first: the rows below carry its id as a foreign key
		snapshotUpsert(db, "AGENT_LIST", snapshotId, payload.header, {
			importedBy,
			importedAt,
		}),
		// a re-import may speak for a different set of codes, so the old set goes rather than merges
		db.delete(snapshotAgent).where(eq(snapshotAgent.snapshotId, snapshotId)),
		...chunk(rows).map((part) =>
			db
				.insert(snapshotAgent)
				.values(part.map(({ agentCode }) => ({ snapshotId, agentCode }))),
		),
		// only the two date columns of the agent row: the carrier speaks for a code's service, and
		// nothing else it names about the code is this file's to move
		...chunk(
			changed.map(({ dates }) => dates),
			SEATS_PER_DATE_STATEMENT,
		).map((seats) => datesMoved(db, seats)),
	]);

	return {
		ok: true,
		snapshotId,
		coverage: payload.header.coverage,
		updated: changed.map(({ change }) => change),
		unknownAgentCodes,
	};
}

/**
 * the newest agent list pull stored, by pull date — the coverage window's end (§The date range is
 * the pull date). compared against every stored pull rather than nap's same-coverage-year subset:
 * nap scopes by year because backfilling an earlier year is a legitimate pull there, while an agent
 * list is the roster as it stood on one date, so an older one can only undo what a newer one knew
 */
const newestAgentListPull = (db: Db) =>
	db
		.select({ coverageTo: carrierSnapshot.coverageTo })
		.from(carrierSnapshot)
		.where(eq(carrierSnapshot.reportType, "AGENT_LIST"))
		.orderBy(desc(carrierSnapshot.coverageTo))
		.limit(1);

/** five bound parameters a seat: its code in each case arm and in the `in` list, and its two dates */
const SEATS_PER_DATE_STATEMENT = 20;

/**
 * the dates of every seat one chunk of the file moved, in a single statement. one update per seat
 * was the only statement count in this module that grew with the roster, and a first full pull
 * moves every seat the unit has at once.
 */
const datesMoved = (db: Db, seats: Seat[]) =>
	db
		.update(agent)
		.set({
			appointmentDate: dateCase(seats, (seat) => seat.appointmentDate),
			terminationDate: dateCase(seats, (seat) => seat.terminationDate),
		})
		.where(
			inArray(
				agent.agentCode,
				seats.map((seat) => seat.agentCode),
			),
		);

/** `case agent_code when <code> then <date> … end`, which either date column takes the same way */
const dateCase = (seats: Seat[], dateOf: (seat: Seat) => string | null) =>
	sql`case ${agent.agentCode} ${sql.join(
		seats.map((seat) => sql`when ${seat.agentCode} then ${dateOf(seat)}`),
		sql` `,
	)} end`;

/** a blank `Date Appointed` fails the read (`day`, ./report.ts), so the file always carries one */
type ResolvedDates = Seat & { appointmentDate: string };

/**
 * the dates a seat stands on once the file's answers meet the stored ones. a blank cell is the
 * carrier not having reported the fact yet, never the fact being untrue, so it clears nothing.
 *
 * the two sources own their columns differently. the carrier owns appointment outright. service
 * ends at whichever of pru's date and the um's own *Close seat* comes first (decisions.md §Access,
 * "pru's list lags; the um can act the same day"), so a stored termination date only moves earlier.
 */
const resolveDates = (seat: Seat, row: AgentListRow): ResolvedDates => ({
	agentCode: row.agentCode,
	appointmentDate: row.dateAppointed,
	terminationDate: earlier(seat.terminationDate, row.dateTerminated),
});

/** the earlier of two yyyy-mm-dd days, either of which may be unreported */
const earlier = (a: string | null, b: string | null) => {
	if (a === null) return b;
	if (b === null) return a;
	return a < b ? a : b;
};

/** what the write above moves, against what the seat held before it */
function moved(seat: Seat, dates: ResolvedDates): SeatDatesChanged | null {
	const change: SeatDatesChanged = { agentCode: dates.agentCode };
	if (seat.appointmentDate !== dates.appointmentDate) {
		change.appointmentDate = {
			from: seat.appointmentDate,
			to: dates.appointmentDate,
		};
	}
	if (seat.terminationDate !== dates.terminationDate) {
		change.terminationDate = {
			from: seat.terminationDate,
			to: dates.terminationDate,
		};
	}
	return change.appointmentDate || change.terminationDate ? change : null;
}

/**
 * one row per code, the file's last winning. two rows for one code collide on `snapshot_agent`'s
 * key, which would fail the whole batch — and prism has shipped a duplicated agent before
 * (spec/import.md §Identity and keys)
 */
const lastRowPerCode = (rows: AgentListRow[]) => [
	...new Map(rows.map((row) => [row.agentCode, row])).values(),
];

/** the whole row is the record, so a changed row replaces every kept column of the one it keys on */
const REPLACES_KEPT_COLUMNS = {
	accountType: sql`excluded.account_type`,
	contractTypeCode: sql`excluded.contract_type_code`,
	agentCode: sql`excluded.agent_code`,
	agentName: sql`excluded.agent_name`,
	api: sql`excluded.api`,
	ccCredit: sql`excluded.cc_credit`,
	snapshotId: sql`excluded.snapshot_id`,
};

const unclaimed = (
	products: NapProduct[],
	claimed: Array<{ napCode: string }>,
) => {
	const known = new Set(claimed.map((row) => row.napCode));
	return products.filter((product) => !known.has(product.contractTypeCode));
};

const matches = (key: NapRowKey) =>
	and(
		eq(napRow.policyNumber, key.policyNumber),
		eq(napRow.transactionDate, key.transactionDate),
	);

const policyNumbers = (rows: Array<{ policyNumber: string }>) => [
	...new Set(rows.map((row) => row.policyNumber)),
];

type Header = NapImportPayload["header"];

/** the id this file wrote when it was imported before, so its rows repoint rather than orphan */
async function snapshotIdOf(
	db: Db,
	reportType: ReportType,
	header: Header,
): Promise<string | null> {
	const [found] = await db
		.select({ id: carrierSnapshot.id })
		.from(carrierSnapshot)
		.where(
			and(
				eq(carrierSnapshot.reportType, reportType),
				eq(carrierSnapshot.pullerCode, header.pullerCode),
				eq(carrierSnapshot.coverageTo, header.coverage.to),
			),
		)
		.limit(1);
	return found?.id ?? null;
}

/**
 * one upload's snapshot row. a re-import updates the row it keyed on rather than replacing it:
 * `nap_row` and `policy_detail` point here with no delete rule, and d1 enforces every foreign key
 * on every query, so an id that moved would take the rows pointing at it with it
 */
const snapshotUpsert = (
	db: Db,
	reportType: ReportType,
	id: string,
	header: Header,
	imported: { importedBy: string; importedAt: Date },
) =>
	db
		.insert(carrierSnapshot)
		.values({
			id,
			reportType,
			pullerCode: header.pullerCode,
			pullerName: header.pullerName,
			branch: header.branch,
			coverageFrom: header.coverage.from,
			coverageTo: header.coverage.to,
			...imported,
		})
		.onConflictDoUpdate({
			target: [
				carrierSnapshot.reportType,
				carrierSnapshot.pullerCode,
				carrierSnapshot.coverageTo,
			],
			set: imported,
		});

/**
 * the stored nap rows this file's window reaches. the planner drops the rest anyway — a row dated
 * outside the window is untouchable there — so narrowing here changes nothing it decides, and keeps
 * a one-month pull from reading the whole book back out of d1 to throw it away
 */
const storedNapRows = (db: Db, coverage: CoverageWindow) =>
	db
		.select({
			policyNumber: napRow.policyNumber,
			accountType: napRow.accountType,
			contractTypeCode: napRow.contractTypeCode,
			transactionDate: napRow.transactionDate,
			agentCode: napRow.agentCode,
			agentName: napRow.agentName,
			api: napRow.api,
			ccCredit: napRow.ccCredit,
		})
		.from(napRow)
		.where(between(napRow.transactionDate, coverage.from, coverage.to));

/**
 * every code the roster holds and the service dates it holds them under. the agent row is the
 * roster on its own: a code the um added off a carrier file carries no login at all, so joining
 * `user` here would hand the import back the very codes she has just answered for
 */
const rosterRows = (db: Db) =>
	db
		.select({
			agentCode: agent.agentCode,
			appointmentDate: agent.appointmentDate,
			terminationDate: agent.terminationDate,
		})
		.from(agent);

/**
 * the NAP pulls already stored and the codes each covered, this file's own excluded: a re-import
 * must not count itself as its own earlier coverage, which would freeze the months it is rewriting
 */
const earlierPullRows = (db: Db, self: string | null) =>
	db
		.select({
			snapshotId: carrierSnapshot.id,
			coverageFrom: carrierSnapshot.coverageFrom,
			coverageTo: carrierSnapshot.coverageTo,
			agentCode: snapshotAgent.agentCode,
		})
		.from(carrierSnapshot)
		.innerJoin(snapshotAgent, eq(snapshotAgent.snapshotId, carrierSnapshot.id))
		.where(
			and(
				eq(carrierSnapshot.reportType, "NAP"),
				self === null ? undefined : ne(carrierSnapshot.id, self),
			),
		);

function asEarlierPulls(
	rows: Array<{
		snapshotId: string;
		coverageFrom: string;
		coverageTo: string;
		agentCode: string;
	}>,
): EarlierPull[] {
	const pulls = new Map<string, EarlierPull>();
	for (const row of rows) {
		const pull = pulls.get(row.snapshotId) ?? {
			coverage: { from: row.coverageFrom, to: row.coverageTo },
			agentCodes: [],
		};
		pull.agentCodes.push(row.agentCode);
		pulls.set(row.snapshotId, pull);
	}
	return [...pulls.values()];
}

/** one statement per chunk, so a batch's statement count grows with the file and its width doesn't */
function chunk<T>(rows: T[], size = ROWS_PER_STATEMENT): T[][] {
	const chunks: T[][] = [];
	for (let at = 0; at < rows.length; at += size) {
		chunks.push(rows.slice(at, at + size));
	}
	return chunks;
}
