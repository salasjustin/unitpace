import type { Identified, IdentifyResult } from "@/carrier/identify";
import type {
	AgentListImportPayload,
	NapImportPayload,
	PoliciesIssuedImportPayload,
} from "@/carrier/import-inputs";
import type { CoverageWindow, ReportType } from "@/carrier/report";

/**
 * the workbook could not be opened at all — a `.pdf` dropped by habit, or a truncated download.
 * `onRead` throws rather than returning for this one, so it is the panel's reading of that throw
 */
export interface Unopenable {
	ok: false;
	reason: "unopenable";
}

export type FileState = IdentifyResult | Unopenable;

/** the identified half for one report, so a caller reaches that reader's rows without a cast */
export type IdentifiedAs<R extends ReportType> = Extract<
	Identified,
	{ report: R }
>;

export const isIdentified = (result: FileState | null): result is Identified =>
	result?.ok === true;

export const isNap = (read: Identified): read is IdentifiedAs<"NAP"> =>
	read.report === "NAP";

export const isPoliciesIssued = (
	read: Identified,
): read is IdentifiedAs<"POLICIES_ISSUED"> => read.report === "POLICIES_ISSUED";

/**
 * agent list first: a nap import decides which agents its file speaks for from seat dates the
 * roster pull has just moved, so the same drop applied the other way round plans against the
 * dates of a week ago. policies issued last — it adds figures to policies nap has already stored.
 * the update screen lays its three slots out in this order, so it reads in the order it runs in.
 */
export const REPORTS_IN_ORDER = [
	"AGENT_LIST",
	"NAP",
	"POLICIES_ISSUED",
] as const satisfies readonly ReportType[];

/** the reads sorted into the order above, wherever they were collected from */
export function inImportOrder(reads: Identified[]): Identified[] {
	return [...reads].sort(
		(a, b) =>
			REPORTS_IN_ORDER.indexOf(a.report) - REPORTS_IN_ORDER.indexOf(b.report),
	);
}

/** a policy whose two files disagree about when it was issued */
export interface DateDisagreement {
	policyNumber: string;
	/**
	 * policies issued' First Issue Date. read in the browser and never sent — it is the cross-check's
	 * whole input and has no field in any import payload (spec/import.md §Minimum data)
	 */
	firstIssueDate: string;
	/** the earliest transaction nap carries for the policy, which is its issue credit */
	transactionDate: string;
}

/**
 * the two exports checked against each other before either is sent. a policy nap issues on one day
 * and policies issued issues on another means the um exported the two over different windows, or
 * pulled one of them from a stale tab — a pair worth catching while both files are still in hand.
 */
export function dateDisagreements(
	nap: IdentifiedAs<"NAP">,
	issued: IdentifiedAs<"POLICIES_ISSUED">,
): DateDisagreement[] {
	const issuedOn = new Map<string, string>();
	for (const row of nap.rows) {
		const seen = issuedOn.get(row.policyNumber);
		// a policy carries a row per transaction — lapses and reinstatements included — and the
		// earliest of them is the issue credit the first issue date should agree with
		if (seen === undefined || row.transactionDate < seen)
			issuedOn.set(row.policyNumber, row.transactionDate);
	}
	const found: DateDisagreement[] = [];
	for (const { neverSent } of issued.rows) {
		const transactionDate = issuedOn.get(neverSent.policyNumber);
		if (transactionDate === undefined) continue;
		if (transactionDate === neverSent.firstIssueDate) continue;
		found.push({ ...neverSent, transactionDate });
	}
	return found;
}

/** a policy policies issued lists that the nap file reports no transaction for at all */
export interface UnreportedPolicy {
	policyNumber: string;
	/** policies issued' First Issue Date, read in the browser and never sent, as above */
	firstIssueDate: string;
}

/**
 * the standing detector for nap lagging what the agents have sold: a policy policies issued lists
 * and nap does not carry at all (spec/import.md §Cross-check on NAP). a different mistake from a
 * date the two files disagree about — that one says the exports were pulled over different windows,
 * this one that the nap export is short or came from a stale tab — so the two are never merged.
 *
 * nothing found here becomes production: a policies issued row has no case credit, a different
 * product vocabulary and no reversals, so an invented row would outlive the policy.
 */
export function unreportedByNap(
	nap: IdentifiedAs<"NAP">,
	issued: IdentifiedAs<"POLICIES_ISSUED">,
): UnreportedPolicy[] {
	const reported = new Set(nap.rows.map((row) => row.policyNumber));
	const found = new Map<string, UnreportedPolicy>();
	for (const { neverSent } of issued.rows) {
		if (reported.has(neverSent.policyNumber)) continue;
		// a policy listed twice is named once: the warning is about the policy, not its rows
		if (!found.has(neverSent.policyNumber))
			found.set(neverSent.policyNumber, { ...neverSent });
	}
	return [...found.values()];
}

/** what the staged files together say about the window they cover */
export interface CoverageSpread {
	/** two of them carry windows that are not the same */
	differ: boolean;
	/**
	 * the span every staged file covers — the latest `from` against the earliest `to`. null where the
	 * windows miss each other entirely, which is one export pulled over a half of the year the others
	 * do not reach at all
	 */
	overlap: CoverageWindow | null;
}

/**
 * the three exports are pulled one at a time, so a window she widened between two of them leaves
 * every check across the files holding only where they overlap (spec/import.md §Cross-check on NAP).
 * a statement, never a refusal: a file covering its own window is what a file is. yyyy-mm-dd sorts
 * as it reads, so the latest start and the earliest end are a string comparison.
 */
export function coverageSpread(reads: Identified[]): CoverageSpread {
	const windows = reads.map((read) => read.header.coverage);
	const first = windows[0];
	if (!first) return { differ: false, overlap: null };
	const differ = windows.some(
		(window) => window.from !== first.from || window.to !== first.to,
	);
	const from = windows.reduce(
		(latest, window) => (window.from > latest ? window.from : latest),
		first.from,
	);
	const to = windows.reduce(
		(earliest, window) => (window.to < earliest ? window.to : earliest),
		first.to,
	);
	return { differ, overlap: from > to ? null : { from, to } };
}

export function napPayload(read: IdentifiedAs<"NAP">): NapImportPayload {
	return { header: read.header, rows: read.rows, products: read.products };
}

export function agentListPayload(
	read: IdentifiedAs<"AGENT_LIST">,
): AgentListImportPayload {
	return { header: read.header, rows: read.rows };
}

/** the `neverSent` half of every row is dropped here, which is the only place it could have left */
export function policiesIssuedPayload(
	read: IdentifiedAs<"POLICIES_ISSUED">,
): PoliciesIssuedImportPayload {
	return { header: read.header, rows: read.rows.map((row) => row.kept) };
}
