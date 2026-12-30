import { and, desc, eq, notExists, sql } from "drizzle-orm";
import { type AnySQLiteColumn, alias } from "drizzle-orm/sqlite-core";
import {
	type ActivityDraft,
	type ActivityWrite,
	activityWriteFor,
	type ClientMove,
	type CorrectResult,
	correctActivity,
	type RecordResult,
	type RemoveResult,
	readActivityFor,
	readClientMoves,
	refuseActivityDraft,
	removeActivity,
	rowOf,
} from "@/activity/activity.server";
import { type Occupation, readOccupations } from "@/activity/catalogue.server";
import {
	CLIENT_STEPS,
	type ClientStep,
	isClientStep,
} from "@/activity/funnels";
import type { CountingSeat } from "@/auth/seat";
import { mayManage } from "@/auth/seat-rules";
import { ensureAgentRow, ensureAgentRows } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	activity,
	type ClientWarmth,
	client,
	type SeatRole,
} from "@/db/schema";
import { isInOpenMonth } from "@/lib/manila-month";
import { type HelperChoice, umChoice } from "@/team/helper-choices";
import { readUnitTeam } from "@/team/team.server";

/**
 * where a client stands, derived from their funnel moves on every read and stored nowhere
 * (ticket t3). *Scheduled* is the floor rather than a step: a client with a meeting and no
 * presentation behind it is scheduled, which is a status and not a stage. there is nothing past
 * *Submitted* — *Issued* is a unit figure from the import and never a client's status
 */
export type ClientStatus = "scheduled" | ClientStep;

/**
 * the seat a read is answered for. an alias goes back to the agent who logged the client and to
 * nobody else: a um reads what is derived — counts, rates, occupations — and never a name
 * (plan/activity-record/decisions.md §Clients, reversed)
 */
export interface AskingSeat {
	agentCode: string | null;
	role: SeatRole;
}

export interface ClientDraft {
	agentCode: string;
	alias: string;
	/** from the unit's list, or typed under *Other*; never both, which the table's check holds */
	occupationId?: string;
	occupationOther?: string;
	warmth?: ClientWarmth;
	referrerAlias?: string;
	/** the appointment that starts them, manila yyyy-mm-dd — a day still to come is the usual one */
	scheduledOn?: string;
}

/** one client as the agent's own list holds them; the two aliases are null to every other seat */
export interface ClientRow {
	id: string;
	alias: string | null;
	occupationId: string | null;
	occupationOther: string | null;
	warmth: ClientWarmth | null;
	referrerAlias: string | null;
	scheduledOn: string | null;
	status: ClientStatus;
	/**
	 * the day the client reached the step they stand on, null while they are only scheduled. the
	 * step's own day and never the booking — dating a presented row with the appointment would say
	 * the booking happened when the presentation did
	 */
	movedOn: string | null;
}

/** one client with the moves the status was derived from, newest move last */
export interface ClientDetail extends ClientRow {
	moves: Array<{ step: ClientStep; date: string }>;
}

/**
 * starts a client: the record an agent fills in when they schedule an appointment, or after a
 * presentation they log first. no date refusal — a scheduled meeting is a day still to come, which
 * is the point of scheduling one
 */
export async function startClient(
	db: Db,
	draft: ClientDraft,
): Promise<{ id: string }> {
	const id = crypto.randomUUID();
	await db.batch([
		// as on activity: a code can reach a seat without an agency-side row behind it
		ensureAgentRow(db, draft.agentCode),
		db.insert(client).values({
			id,
			agentCode: draft.agentCode,
			alias: draft.alias,
			occupationId: draft.occupationId ?? null,
			occupationOther: draft.occupationOther ?? null,
			warmth: draft.warmth ?? null,
			referrerAlias: draft.referrerAlias ?? null,
			scheduledOn: draft.scheduledOn ?? null,
		}),
	]);
	return { id };
}

/**
 * the seat carries no agent code and so owns no client to start; or the occupation is one the
 * unit's list never offered, which the column's key would otherwise refuse as a constraint failure
 */
export type StartClientResult =
	| { ok: true; id: string }
	| { ok: false; reason: "no_agent_code" }
	| { ok: false; reason: "unknown_occupation" };

/**
 * starts a client for the signed-in seat. the owner is the seat's own code and never a sent one,
 * and the occupation is checked against the same list the sheet's picker is filled from — the
 * endpoint is reachable without the sheet, so neither is the sheet's to keep right
 */
export async function startClientAs(
	db: Db,
	seat: CountingSeat,
	draft: Omit<ClientDraft, "agentCode">,
): Promise<StartClientResult> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	if (draft.occupationId !== undefined) {
		const offered = await readOccupations(db);
		if (!offered.some((job) => job.id === draft.occupationId))
			return { ok: false, reason: "unknown_occupation" };
	}
	const { id } = await startClient(db, { ...draft, agentCode: seat.agentCode });
	return { ok: true, id };
}

/**
 * a client's details as a sheet submits them — the presentation's, or the same fields opened again
 * later from the client's page. the whole set the sheet shows, so a field the agent emptied there
 * arrives absent and is cleared here. the alias is the one field with no blank: a client with no
 * word for them is nobody
 */
export interface ClientDetailsDraft {
	clientId: string;
	alias: string;
	/** from the unit's list, or typed under *Other*; never both, which the table's check holds */
	occupationId?: string;
	occupationOther?: string;
	warmth?: ClientWarmth;
	referrerAlias?: string;
}

export type SaveDetailsResult =
	| { ok: true }
	| { ok: false; reason: "no_agent_code" }
	| { ok: false; reason: "unknown_client" }
	| { ok: false; reason: "unknown_occupation" };

/**
 * writes the details the agent fills in at the presentation. this is the only edit a client's own
 * record has: t3 wrote these columns at *Schedule* and changed them nowhere, so a mistyped alias
 * was permanent (ticket t9). no date rule — a detail is not dated, so a typo is the agent's to fix
 * whatever month the meeting fell in; it is the *moves* the open month holds
 */
export async function updateClientDetailsAs(
	db: Db,
	seat: CountingSeat,
	details: ClientDetailsDraft,
): Promise<SaveDetailsResult> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	const owned = await readClientRow(db, details.clientId);
	if (owned?.agentCode !== seat.agentCode) {
		return { ok: false, reason: "unknown_client" };
	}
	// the same list the sheet's picker is filled from, as on the client the sheet started
	if (details.occupationId !== undefined) {
		const offered = await readOccupations(db);
		if (!offered.some((job) => job.id === details.occupationId))
			return { ok: false, reason: "unknown_occupation" };
	}
	await db
		.update(client)
		.set({
			alias: details.alias,
			occupationId: details.occupationId ?? null,
			occupationOther: details.occupationOther ?? null,
			warmth: details.warmth ?? null,
			referrerAlias: details.referrerAlias ?? null,
		})
		.where(eq(client.id, details.clientId));
	return { ok: true };
}

export interface ClientMoveDraft {
	/** the seat's own code: a move is the agent's own record of their client */
	agentCode: string;
	clientId: string;
	step: ClientStep;
	/** the day it happened, manila yyyy-mm-dd — the move is filled in after the meeting */
	date: string;
	/** the um's code when the um was at the presentation: the tag that credits them */
	helpedBy?: string;
}

/**
 * `unknown_client` is the client not being this agent's or not being there at all — one reason, as
 * on an activity id. `step_already_recorded` is a step pressed twice: each move is its own action
 * on a step the client has not reached, so a second press is a double-submit and not a second
 * presentation. a step *behind* the one they stand on is none of it — a presentation logged after
 * the close is the agent filling in what they skipped
 */
export type MoveResult =
	| RecordResult
	| { ok: false; reason: "unknown_client" }
	| { ok: false; reason: "step_already_recorded" };

/**
 * a move as the seat makes it: the seat may carry no code, and a presentation is tagged with the um
 * or with nobody — `not_the_um` is any other code, another agent's included
 */
export type MoveClientResult =
	| MoveResult
	| { ok: false; reason: "no_agent_code" }
	| { ok: false; reason: "not_the_um" };

/**
 * a client move's tag names the unit's um and nobody else. the um tagging themselves passes here
 * and is refused by `refuseActivityDraft`, which refuses anyone's own code
 */
async function refuseNotTheUm(
	db: Db,
	helpedBy: string | undefined,
	today: string,
): Promise<{ ok: false; reason: "not_the_um" } | undefined> {
	if (helpedBy === undefined) return undefined;
	const { manager } = await readUnitTeam(db, today);
	return manager?.agentCode === helpedBy
		? undefined
		: { ok: false, reason: "not_the_um" };
}

/**
 * moves a client along their funnel, as an activity with its date and the client on it. every
 * refusal but the step's own is `refuseActivityDraft`'s, so the day rules and the helper-credit
 * rule stay the record's single set; the write itself carries the step guard below
 */
export async function moveClient(
	db: Db,
	move: ClientMoveDraft,
	today: string,
): Promise<MoveResult> {
	const owned = await readClientRow(db, move.clientId);
	if (owned?.agentCode !== move.agentCode) {
		return { ok: false, reason: "unknown_client" };
	}
	const refusal = await refuseActivityDraft(db, moveDraft(move), today);
	if (refusal) return refusal;
	return pressStepOnce(db, move);
}

/** the move as the record holds it, which is what the refusals read and what the write becomes */
const moveDraft = (move: ClientMoveDraft): ActivityDraft => ({
	agentCode: move.agentCode,
	date: move.date,
	what: { funnelStep: move.step, clientId: move.clientId },
	// the client's move, not the agent's own log: it is the step that says it happened
	recordedBy: "client_move",
	helpedBy: move.helpedBy,
});

/** the same table again, so the guard can ask what the client already stands on */
const recorded = alias(activity, "recorded");
const superseding = alias(activity, "superseding");

/**
 * writes the move only if the step is not on the client already, as one statement: a read then a
 * write leaves a window two presses both pass, and a duplicate presentation carrying a helper tag
 * pays that helper twice. the losing press then finds its own id absent — a readback by an id
 * nobody else generated is no race of its own.
 *
 * no index can stand in for this. the predicate is `readClientMoves`'s current view, which asks
 * whether another row supersedes this one, and a sqlite partial index sees only its own row's
 * columns (t9, lead 2026-09-24): a plain unique key would refuse every correction, and one over
 * `supersedes_id is null` would refuse a legitimate press after a removal
 */
async function pressStepOnce(
	db: Db,
	move: ClientMoveDraft,
): Promise<MoveResult> {
	const write = activityWriteFor(moveDraft(move));
	const alreadyRecorded = db
		.select({ one: sql`1` })
		.from(recorded)
		.where(
			and(
				eq(recorded.clientId, move.clientId),
				eq(recorded.funnelStep, move.step),
				eq(recorded.removal, false),
				notExists(
					db
						.select({ one: sql`1` })
						.from(superseding)
						.where(eq(superseding.supersedesId, recorded.id)),
				),
			),
		);
	// as on startClient: a helper's code can reach a seat with no agency-side row behind it. it
	// goes ahead of the insert rather than beside it in a batch — d1 prepares a batch's statements
	// and the guard is a raw one — and it is idempotent, so a press that loses leaves nothing behind
	await ensureAgentRows(
		db,
		move.helpedBy === undefined
			? [move.agentCode]
			: [move.agentCode, move.helpedBy],
	);
	const filled = moveColumns(write);
	await db.run(sql`
		insert into ${activity} (${sql.join(
			filled.map(([column]) => sql.identifier(column.name)),
			sql`, `,
		)})
		select ${sql.join(
			filled.map(([, value]) => sql`${value}`),
			sql`, `,
		)}
		where ${notExists(alreadyRecorded)}
	`);
	const landed = await db
		.select({ id: activity.id })
		.from(activity)
		.where(eq(activity.id, write.id))
		.limit(1);
	return landed.length === 0
		? { ok: false, reason: "step_already_recorded" }
		: { ok: true, activity: rowOf(write) };
}

/**
 * the columns a move fills, each beside its value so the insert's two lists cannot drift apart.
 * every other column takes its own default — `recorded_at` its timestamp, the rest null or false
 */
const moveColumns = (
	write: ActivityWrite,
): [column: AnySQLiteColumn, value: string | null][] => [
	[activity.id, write.id],
	[activity.agentCode, write.agentCode],
	[activity.activityDate, write.date],
	[activity.funnelStep, write.funnelStep],
	[activity.recordedBy, write.recordedBy],
	[activity.clientId, write.clientId],
	[activity.helpedBy, write.helpedBy],
];

/**
 * the seat's own move on their own client, with a presentation's tag held to the um.
 * `refuseActivityDraft` does the rest of the refusing: nobody helps themselves, and no step but a
 * presentation carries a tag at all
 */
export async function moveClientAs(
	db: Db,
	seat: CountingSeat,
	move: Omit<ClientMoveDraft, "agentCode">,
	today: string,
): Promise<MoveClientResult> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	const refusal = await refuseNotTheUm(db, move.helpedBy, today);
	if (refusal) return refusal;
	return moveClient(db, { ...move, agentCode: seat.agentCode }, today);
}

/** the day and the tag are a correction's whole of it: the step and the client are the row's own */
export interface ClientMoveCorrection {
	activityId: string;
	date: string;
	/** left out to take the tag off, which takes the helper's credit with it */
	helpedBy?: string;
}

/**
 * `not_a_client_move` is an activity id that carries no client — an approach, or one of the unit's
 * activities. it is refused rather than passed on, or this path would be a second way to edit the
 * agent's own day, one that never went past the day rules `correctActivity` applies to a move
 */
export type CorrectMoveResult =
	| CorrectResult
	| { ok: false; reason: "no_agent_code" }
	| { ok: false; reason: "not_the_um" }
	| { ok: false; reason: "not_a_client_move" };

export type RemoveMoveResult =
	| RemoveResult
	| { ok: false; reason: "no_agent_code" }
	| { ok: false; reason: "not_a_client_move" };

/**
 * corrects one of the seat's own moves: a later row carrying the right day, standing in the earlier
 * one's place. the step and the client come from the row being corrected rather than from the
 * caller, so a correction can neither move a client along their funnel nor move a move to another
 * client — a step pressed by mistake is taken back off with `removeClientMoveAs` and pressed again.
 * the open month is `correctActivity`'s rule and is applied to both days, the old and the new
 */
export async function correctClientMoveAs(
	db: Db,
	seat: CountingSeat,
	correction: ClientMoveCorrection,
	today: string,
): Promise<CorrectMoveResult> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	const move = await readOwnClientMove(
		db,
		seat.agentCode,
		correction.activityId,
	);
	if (!move.ok) return move;
	const refusal = await refuseNotTheUm(db, correction.helpedBy, today);
	if (refusal) return refusal;
	return correctActivity(
		db,
		{
			agentCode: seat.agentCode,
			activityId: correction.activityId,
			date: correction.date,
			what: { funnelStep: move.step, clientId: move.clientId },
			helpedBy: correction.helpedBy,
		},
		today,
	);
}

/**
 * takes one of the seat's own moves back off the client, by the same mechanism a correction uses:
 * a later row that supersedes it and stands in for nothing. the step is the client's to reach again
 * afterwards, which is how a step pressed by mistake is undone
 */
export async function removeClientMoveAs(
	db: Db,
	seat: CountingSeat,
	removal: { activityId: string },
	today: string,
): Promise<RemoveMoveResult> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	const move = await readOwnClientMove(db, seat.agentCode, removal.activityId);
	if (!move.ok) return move;
	return removeActivity(
		db,
		{ agentCode: seat.agentCode, activityId: removal.activityId },
		today,
	);
}

/**
 * the step and the client a write is about to replace, read off the row itself. scoped to the agent
 * whose activity it is, so *exists, but not yours* is unanswerable here as it is on the day's own
 * corrections
 */
async function readOwnClientMove(
	db: Db,
	agentCode: string,
	activityId: string,
): Promise<
	| { ok: true; step: ClientStep; clientId: string }
	| { ok: false; reason: "unknown_activity" }
	| { ok: false; reason: "not_a_client_move" }
> {
	const original = await readActivityFor(db, agentCode, activityId);
	if (original === undefined) return { ok: false, reason: "unknown_activity" };
	return isClientStep(original.funnelStep) && original.clientId !== null
		? { ok: true, step: original.funnelStep, clientId: original.clientId }
		: { ok: false, reason: "not_a_client_move" };
}

/**
 * one agent's clients, newest first. another agent reads nothing at all — only the agent who logged
 * a client sees them — and a seat that manages agents reads the rows with both aliases withheld
 */
export async function readClients(
	db: Db,
	ownerCode: string,
	asking: AskingSeat,
): Promise<ClientRow[]> {
	if (!maySeeClients(asking, ownerCode)) return [];
	const [rows, moves] = await Promise.all([
		db
			.select()
			.from(client)
			.where(eq(client.agentCode, ownerCode))
			.orderBy(desc(client.createdAt)),
		readClientMoves(db, { agentCode: ownerCode }),
	]);
	return rows.map((row) => asClientRow(row, moves, asking));
}

/** one client row by id, whoever is asking — the caller decides what the asking seat may have of it */
async function readClientRow(db: Db, clientId: string) {
	const [row] = await db
		.select()
		.from(client)
		.where(eq(client.id, clientId))
		.limit(1);
	return row;
}

/** one client and the moves behind their status, read under the same alias rule as the list */
export async function readClient(
	db: Db,
	clientId: string,
	asking: AskingSeat,
): Promise<ClientDetail | undefined> {
	const row = await readClientRow(db, clientId);
	if (row === undefined || !maySeeClients(asking, row.agentCode)) {
		return undefined;
	}
	const moves = await readClientMoves(db, { clientId });
	return {
		...asClientRow(row, moves, asking),
		moves: moves.map(({ step, date }) => ({ step, date })),
	};
}

/**
 * how far a client got, from their moves. the furthest step reached wins whatever order they were
 * logged in — a closed client whose presentation was logged afterwards is still closed
 */
export function clientStatus(steps: readonly ClientStep[]): ClientStatus {
	let status: ClientStatus = "scheduled";
	for (const step of CLIENT_STEPS) {
		if (steps.includes(step)) status = step;
	}
	return status;
}

/**
 * whether the seat reads this agent's clients at all: their own, or a seat that manages agents,
 * which is where the um's derived figures come from. `mayManage` is the one place roles are
 * decided, so this asks it rather than listing roles again
 */
const maySeeClients = (asking: AskingSeat, ownerCode: string) =>
	asking.agentCode === ownerCode || mayManage(asking.role, "agent");

function asClientRow(
	row: typeof client.$inferSelect,
	moves: readonly ClientMove[],
	asking: AskingSeat,
): ClientRow {
	const own = asking.agentCode === row.agentCode;
	const made = moves.filter((move) => move.clientId === row.id);
	const status = clientStatus(made.map((move) => move.step));
	return {
		id: row.id,
		// both aliases go the same way: the client's own, and whoever referred them
		alias: own ? row.alias : null,
		occupationId: row.occupationId,
		occupationOther: row.occupationOther,
		warmth: row.warmth,
		referrerAlias: own ? row.referrerAlias : null,
		scheduledOn: row.scheduledOn,
		status,
		// the moves arrive oldest first, so the last one carrying the step is the day it happened
		movedOn: made.filter((move) => move.step === status).at(-1)?.date ?? null,
	};
}

/**
 * one client as the agent's own tab lists them. the occupation arrives as the word the row reads,
 * so the screen looks nothing up; the referrer is the client's own page and not the list's. `alias`
 * is typed nullable by the read's alias rule and is never null here — the list is the owner's own
 */
export interface ClientListRow {
	id: string;
	alias: string | null;
	/** from the unit's list or typed under *Other*; null where the agent skipped it */
	occupation: string | null;
	warmth: ClientWarmth | null;
	scheduledOn: string | null;
	status: ClientStatus;
	/** the day the step the row reads happened; null on a client with only a meeting booked */
	movedOn: string | null;
}

/**
 * the signed-in seat's own clients, newest first. no owner code to send: the list is the seat's
 * own, so there is no route by which one agent names another's clients — and a seat carrying no
 * agent code owns none
 */
export async function readMyClientsAs(
	db: Db,
	seat: AskingSeat,
): Promise<ClientListRow[]> {
	if (seat.agentCode === null) return [];
	const [rows, jobs] = await Promise.all([
		readClients(db, seat.agentCode, seat),
		readOccupations(db),
	]);
	const named = new Map(jobs.map((job) => [job.id, job.name]));
	return rows.map((row) => ({
		id: row.id,
		alias: row.alias,
		occupation: occupationWord(row, named),
		warmth: row.warmth,
		scheduledOn: row.scheduledOn,
		status: row.status,
		movedOn: row.movedOn,
	}));
}

/**
 * one funnel move as the client's own page holds it: the id a correction names it by, and whether
 * the open month still holds the day, so the page offers the correction where there is one to make
 */
export interface ClientPageMove {
	activityId: string;
	step: ClientStep;
	date: string;
	/** the code tagged as having helped; the page reads the name off `um` where it is the um's */
	helpedBy: string | null;
	correctable: boolean;
}

/**
 * one client as their own page holds them. the alias is not nullable here as it is on the list's
 * row: this read is the owner's own or it is nothing at all
 */
export interface ClientPage {
	id: string;
	alias: string;
	/** the word the page reads, from the unit's list or the agent's own typing */
	occupation: string | null;
	/** the two behind that word, for the details form's picker and its *Other* field */
	occupationId: string | null;
	occupationOther: string | null;
	warmth: ClientWarmth | null;
	referrerAlias: string | null;
	scheduledOn: string | null;
	status: ClientStatus;
	/** the moves made, oldest first */
	moves: ClientPageMove[];
	/** the steps the client has not reached, in the funnel's order: one action apiece, and no more */
	next: ClientStep[];
	/** the unit's list, for the occupation picker on the details the presentation fills in */
	occupations: Occupation[];
	/** the um, whom a presentation may be tagged as made with; null when the asking agent is the um */
	um: HelperChoice | null;
}

/**
 * one client's own page, for the agent who logged them and for nobody else. the um reads an agent's
 * clients derived and alias-free through `readClients`, and there is no page on which she reads one
 * — so this read is scoped to the seat's own code rather than to what `mayManage` allows
 */
export async function readMyClientPageAs(
	db: Db,
	seat: CountingSeat,
	clientId: string,
	today: string,
): Promise<ClientPage | undefined> {
	if (seat.agentCode === null) return undefined;
	const row = await readClientRow(db, clientId);
	if (row === undefined || row.agentCode !== seat.agentCode) return undefined;
	const [moves, jobs, team] = await Promise.all([
		readClientMoves(db, { clientId }),
		readOccupations(db),
		readUnitTeam(db, today),
	]);
	const named = new Map(jobs.map((job) => [job.id, job.name]));
	return {
		id: row.id,
		alias: row.alias,
		occupation: occupationWord(row, named),
		occupationId: row.occupationId,
		occupationOther: row.occupationOther,
		warmth: row.warmth,
		referrerAlias: row.referrerAlias,
		scheduledOn: row.scheduledOn,
		status: clientStatus(moves.map((move) => move.step)),
		moves: moves.map((move) => ({
			activityId: move.id,
			step: move.step,
			date: move.date,
			helpedBy: move.helpedBy,
			// the day's own rule, so the page carries no second month calculation
			correctable: isInOpenMonth(move.date, today),
		})),
		next: CLIENT_STEPS.filter(
			(step) => !moves.some((made) => made.step === step),
		),
		occupations: jobs,
		um: umChoice(team, seat.agentCode),
	};
}

/**
 * the agent's own words win: a job typed under *Other* is what they called it, and a list job the
 * um has since deleted reads as no job rather than as its id
 */
export function occupationWord(
	row: Pick<ClientRow, "occupationId" | "occupationOther">,
	named: Map<string, string>,
): string | null {
	if (row.occupationOther !== null) return row.occupationOther;
	if (row.occupationId === null) return null;
	return named.get(row.occupationId) ?? null;
}
