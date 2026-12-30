import { monthBefore, monthOf } from "@/lib/manila-month";
import type { NapRow } from "./nap";
import type { CoverageWindow } from "./report";

/** an agent's dates as the import resolves them, latest AGENT LIST row first, else the seat's own */
export interface Seat {
	agentCode: string;
	appointmentDate: string | null;
	terminationDate: string | null;
}

/** what identifies one stored NAP row, for a removal that carries no other column */
export interface NapRowKey {
	policyNumber: string;
	transactionDate: string;
}

/** the two figures a frozen month's comparison is read on */
export interface NapFigures {
	api: number;
	ccCredit: number;
}

/**
 * one transaction a frozen month disagrees on, keyed as stored rows are — so a lapse and the issue
 * credit it reverses stay two lines under one policy number. the absent side is `null` rather than
 * zeroes: zero is a real figure here, and a reversal carries negatives.
 */
export type FrozenDisagreement = NapRowKey &
	(
		| { kind: "add"; stored: null; inFile: NapFigures }
		| { kind: "update"; stored: NapFigures; inFile: NapFigures }
		| { kind: "remove"; stored: NapFigures; inFile: null }
	);

/** a closed month an earlier pull already covered, whose rows this file disagrees with */
export interface FrozenMonth {
	month: string;
	agentCode: string;
	/** every policy `disagreements` names, each once however many of its transactions disagree */
	policyNumbers: string[];
	disagreements: FrozenDisagreement[];
}

/** a NAP snapshot already stored, and the agent codes it covered */
export interface EarlierPull {
	coverage: CoverageWindow;
	agentCodes: string[];
}

export interface PlanNapInput {
	/** the file header's date range */
	coverage: CoverageWindow;
	/** the file's kept rows */
	rows: NapRow[];
	seats: Seat[];
	/** every NAP row already held, whatever its date */
	stored: NapRow[];
	earlier: EarlierPull[];
}

export type NapImportPlan =
	| { ok: false; reason: "stale-pull"; pullDate: string; newest: string }
	| {
			ok: true;
			add: NapRow[];
			update: NapRow[];
			remove: NapRowKey[];
			frozen: FrozenMonth[];
			/** codes the file attributes production to that no seat carries */
			unknownAgentCodes: string[];
			/** what this pull covered, for the next import's `earlier` — `inScope`, as stored */
			coveredAgentCodes: string[];
	  };

/**
 * what an NAP file may change, decided against the pull date and never the wall clock, so a replay
 * of the same file decides the same way (spec/import.md §Scope 1, §Applying each report → NAP).
 */
export function planNapImport(input: PlanNapInput): NapImportPlan {
	const pullDate = input.coverage.to;
	const newest = newestPullOfYear(input.earlier, input.coverage.from);
	if (newest !== null && newest > pullDate) {
		return { ok: false, reason: "stale-pull", pullDate, newest };
	}
	const spokenFor = inScope(input, pullDate);
	const touchable = (row: NapRow) =>
		spokenFor.has(row.agentCode) && covers(input.coverage, row);
	const incoming = input.rows.filter(touchable);
	const held = input.stored.filter(touchable);

	const plan: NapImportPlan = {
		ok: true,
		add: [],
		update: [],
		remove: [],
		frozen: [],
		unknownAgentCodes: unseatedCodes(input),
		coveredAgentCodes: [...spokenFor],
	};
	for (const pair of diffByAgentMonth(incoming, held)) {
		if (isOpen(pair.month, pullDate) || !wasCovered(input.earlier, pair)) {
			plan.add.push(...pair.add);
			plan.update.push(...pair.update);
			plan.remove.push(...pair.remove);
			continue;
		}
		plan.frozen.push({
			month: pair.month,
			agentCode: pair.agentCode,
			policyNumbers: disagreeing(pair),
			disagreements: pair.disagreements,
		});
	}
	return plan;
}

/**
 * codes the file attributes production to that no seat carries at all, active or not — the import
 * screen's *Open Team* message (spec/import.md §Applying each report). the code is named, never used
 * to drop a row: production Pru reported does not go on the floor for want of a seat.
 */
function unseatedCodes(input: PlanNapInput): string[] {
	const seated = new Set(input.seats.map((seat) => seat.agentCode));
	const unseated = new Set<string>();
	for (const row of input.rows) {
		if (!seated.has(row.agentCode)) unseated.add(row.agentCode);
	}
	return [...unseated];
}

/** every change the file asks for against one agent's rows in one month */
interface PairDiff {
	agentCode: string;
	month: string;
	add: NapRow[];
	update: NapRow[];
	remove: NapRowKey[];
	/** the same changes as the three above, told as a comparison — what a frozen month reports */
	disagreements: FrozenDisagreement[];
}

/**
 * the file's rows against the stored ones, split by agent and month, because those two are what a
 * month's freeze is decided over. a pair exists only where something disagrees, so a closed month
 * an earlier pull covered and the file matches never reaches the decision at all.
 */
function diffByAgentMonth(incoming: NapRow[], held: NapRow[]): PairDiff[] {
	const pairs = new Map<string, PairDiff>();
	const pairFor = (row: NapRow) => {
		const month = monthOf(row.transactionDate);
		const id = `${row.agentCode}|${month}`;
		const found = pairs.get(id);
		if (found) return found;
		const fresh: PairDiff = {
			agentCode: row.agentCode,
			month,
			add: [],
			update: [],
			remove: [],
			disagreements: [],
		};
		pairs.set(id, fresh);
		return fresh;
	};

	const byKey = new Map(held.map((row) => [keyOf(row), row]));
	for (const row of incoming) {
		const stored = byKey.get(keyOf(row));
		if (!stored) {
			const pair = pairFor(row);
			pair.add.push(row);
			pair.disagreements.push({
				...identityOf(row),
				kind: "add",
				stored: null,
				inFile: figuresOf(row),
			});
		} else if (differs(stored, row)) {
			const pair = pairFor(row);
			pair.update.push(row);
			pair.disagreements.push({
				...identityOf(row),
				kind: "update",
				stored: figuresOf(stored),
				inFile: figuresOf(row),
			});
		}
	}
	const inFile = new Set(incoming.map(keyOf));
	for (const row of held) {
		if (inFile.has(keyOf(row))) continue;
		const pair = pairFor(row);
		const key = identityOf(row);
		pair.remove.push(key);
		pair.disagreements.push({
			...key,
			kind: "remove",
			stored: figuresOf(row),
			inFile: null,
		});
	}
	return [...pairs.values()];
}

/**
 * a month takes changes until the end of the one after it — august until september 30, then it
 * freezes (spec/import.md §Scope 1). measured off the pull date, so a replayed file freezes the
 * same months it froze the first time. `isInOpenMonth` is a different window and does not fit here:
 * it is the um's day-correction grace, which closes on the 5th rather than at month end.
 */
const isOpen = (month: string, pullDate: string) => {
	const current = monthOf(pullDate);
	return month === current || month === monthBefore(current);
};

/**
 * whether an earlier pull already reached this agent in this month. a month covered with no rows
 * for them counts: it is evidence nothing happened there, so a credit arriving against it late is
 * a disagreement worth naming rather than a gap to fill.
 */
const wasCovered = (earlier: EarlierPull[], pair: PairDiff) =>
	earlier.some(
		(pull) =>
			pull.agentCodes.includes(pair.agentCode) &&
			monthOf(pull.coverage.from) <= pair.month &&
			monthOf(pull.coverage.to) >= pair.month,
	);

/** the policy numbers a frozen pair disagrees on, each named once however many rows carry it */
const disagreeing = (pair: PairDiff) => [
	...new Set(pair.disagreements.map((row) => row.policyNumber)),
];

/**
 * whether the file's window reaches this row's date at all. a row outside it is untouched however
 * the months fall, which is what lets earlier years persist from the upload that covered them
 * (spec/import.md §Scope 2) — and what keeps a window opening mid-month from deleting the days
 * before it.
 */
const covers = (coverage: CoverageWindow, row: NapRow) =>
	row.transactionDate >= coverage.from && row.transactionDate <= coverage.to;

/**
 * the agent codes this file speaks for: an active seat at the pull date, or any code the rows carry.
 * the union is deliberate — the seat half is what lets a deletion be seen, since an active agent
 * with no row in the file had that row withdrawn, and the row half is what stops production Pru
 * reported from being dropped because nobody has made a seat for the code yet. a seat with no
 * appointment date cannot be placed in time, so it is out: this module deletes, and out is the
 * conservative direction.
 */
function inScope(input: PlanNapInput, pullDate: string): Set<string> {
	const codes = new Set(input.rows.map((row) => row.agentCode));
	for (const seat of input.seats) {
		const appointed =
			seat.appointmentDate !== null && seat.appointmentDate <= pullDate;
		const stillOn =
			seat.terminationDate === null || seat.terminationDate >= pullDate;
		if (appointed && stillOn) codes.add(seat.agentCode);
	}
	return codes;
}

/**
 * policy number plus transaction date: unique across the reference pull where policy number alone
 * is not, because a lapse or endorsement comes back as its own later row under the same policy
 * (spec/import.md §Identity and keys, §NAP is a ledger).
 */
const keyOf = (row: NapRow) => `${row.policyNumber}|${row.transactionDate}`;

const identityOf = ({ policyNumber, transactionDate }: NapRow): NapRowKey => ({
	policyNumber,
	transactionDate,
});

const figuresOf = ({ api, ccCredit }: NapRow): NapFigures => ({
	api,
	ccCredit,
});

/** whether any kept column moved — the whole row is the record, so any of them makes it an update */
const differs = (stored: NapRow, incoming: NapRow) =>
	stored.accountType !== incoming.accountType ||
	stored.contractTypeCode !== incoming.contractTypeCode ||
	stored.agentCode !== incoming.agentCode ||
	stored.agentName !== incoming.agentName ||
	stored.api !== incoming.api ||
	stored.ccCredit !== incoming.ccCredit;

/**
 * the latest pull date among earlier pulls opening in this file's coverage year. a file for an
 * earlier year is never stale however old: all its months are closed, and the closed-month rules
 * decide it, which is what lets first-run uploads arrive in any order.
 */
function newestPullOfYear(earlier: EarlierPull[], from: string): string | null {
	const year = from.slice(0, 4);
	let newest: string | null = null;
	for (const pull of earlier) {
		if (pull.coverage.from.slice(0, 4) !== year) continue;
		if (newest === null || pull.coverage.to > newest) newest = pull.coverage.to;
	}
	return newest;
}
