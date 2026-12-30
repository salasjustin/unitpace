import type { CoverageWindow, ReportType } from "@/carrier/report";
import {
	longDayLabel,
	monthLabel,
	shortDayLabel,
} from "@/components/agent/format";
import type { NewAgent } from "./draft";
import type { ImportOutcome } from "./import-outcome";

/** what the um calls each report, as PRISM titles it on its export menu */
export const REPORT_NAME: Record<ReportType, string> = {
	NAP: "NAP",
	AGENT_LIST: "Agent List",
	POLICIES_ISSUED: "Policies Issued",
};

/**
 * the window a file covers, as its filled slot reads it: `1 Jan – 15 Sep 2026`. the start keeps its
 * year only when the window crosses one — a full-history pull spans 5.7 years and both ends matter
 */
export function coverageLabel({ from, to }: CoverageWindow): string {
	const start =
		from.slice(0, 4) === to.slice(0, 4)
			? shortDayLabel(from)
			: longDayLabel(from);
	return `${start} – ${longDayLabel(to)}`;
}

/** a span of whole days, as a custom period reads: `1 Mar – 30 Jun 2026`, or `5 Mar 2026` alone */
export function dayRangeLabel(from: string, to: string): string {
	return from === to ? longDayLabel(to) : coverageLabel({ from, to });
}

/** a yyyy-mm as the frozen-month notice names it: `August 2026`. the year is load-bearing — a
 * first-run upload of last year warns about months two Augusts back */
export function monthYearLabel(month: string): string {
	return `${monthLabel(month)} ${month.slice(0, 4)}`;
}

/**
 * the draft's own two readings, and the only pair in the app that is not pinned to utc. every
 * other label here formats a manila calendar day, where utc is what keeps the day from drifting
 * with the reader's zone; these format an instant she watched pass, so they belong on the clock on
 * her own wall. manila runs eight hours ahead, so pinning these to utc would date a draft staged
 * before 8am to the day before, and read its time eight hours early.
 */
const timeOfDay = new Intl.DateTimeFormat("en-US", {
	hour: "numeric",
	minute: "2-digit",
});

// en-US orders the month first, which the app reads the other way round; en-GB abbreviates
// september `Sept`. so the month is formatted and the day put in front of it, as
// `components/agent/format.ts` does for its own utc days
const monthName = new Intl.DateTimeFormat("en-US", { month: "short" });

/** the moment an instant falls on, as the held draft's line reads it: `10:42 AM` */
const shortTimeLabel = (at: Date) => timeOfDay.format(at);

/** the day an instant falls on in her zone, as the held draft's line reads it: `15 Sep` */
const localDayLabel = (at: Date) => `${at.getDate()} ${monthName.format(at)}`;

/** a dropped file's size beside its name, as the drawn screen reads it: `48 KB`, `2.1 MB` */
export function fileSizeLabel(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	const kb = bytes / 1024;
	if (kb < 1024) return `${Math.round(kb)} KB`;
	return `${(kb / 1024).toFixed(1)} MB`;
}

const peso = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
});

/**
 * an annualised premium as the closed-month comparison reads it: `₱18,000.00`. a negative keeps its
 * sign rather than reading as an error — a reversal is an ordinary row with the sign flipped
 */
export function pesoLabel(amount: number): string {
	return peso.format(amount);
}

const wholePeso = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});

/**
 * an amount the performance screen spells out: `₱36,000`, `₱5,400,000`. a target and a threshold are
 * round figures somebody typed, and no screen there shows a centavo
 */
export function wholePesoLabel(amount: number): string {
	return wholePeso.format(amount);
}

const threeFigures = new Intl.NumberFormat("en-PH", {
	maximumSignificantDigits: 3,
});

/**
 * an amount as the performance screen's headline figures read it: three significant figures with
 * the trailing zeros dropped, thousands as `k` and millions as `M` — `₱0`, `₱4k`, `₱13.2k`,
 * `₱176k`, `₱1.69M`. under a thousand is already three figures or fewer and carries no unit.
 *
 * the unit is picked off the rounded figure rather than the raw one, so `₱999.6` reads `₱1k` rather
 * than rounding up into a `₱1,000` the `k` scale was there to avoid
 */
export function compactPesoLabel(amount: number): string {
	const sign = amount < 0 ? "-" : "";
	const size = Number(Math.abs(amount).toPrecision(3));
	if (size >= 1_000_000)
		return `${sign}₱${threeFigures.format(size / 1_000_000)}M`;
	if (size >= 1_000) return `${sign}₱${threeFigures.format(size / 1_000)}k`;
	return `${sign}₱${threeFigures.format(size)}`;
}

/** the carrier's own case count beside the premium it credits: `1 case`, `0 cases`, `-1 case` */
export function caseCount(credit: number): string {
	return `${credit} ${Math.abs(credit) === 1 ? "case" : "cases"}`;
}

/** `1 policy` / `4 policies`, so a count never reads as `1 policies` */
export function policyCount(count: number): string {
	return `${count} ${count === 1 ? "policy" : "policies"}`;
}

/** `1 row` / `164 rows`, so a one-row file never reads as `1 rows` */
export function rowCount(count: number): string {
	return `${count} ${count === 1 ? "row" : "rows"}`;
}

/**
 * the agents strip's statement of fact, which the list it opens takes for its own title. the count
 * carries the verb with it
 */
export function agentsAddedHeading(count: number): string {
	return count === 1
		? "1 agent will be added to Team"
		: `${count} agents will be added to Team`;
}

/** the products strip's statement, the same shape as the first */
export function productsAddedHeading(count: number): string {
	return count === 1
		? "1 product will be added to Plans"
		: `${count} products will be added to Plans`;
}

/**
 * one new agent's service line, in three readings the row must not blur: still appointed, left on a
 * date, and no dates at all. only the Agent List carries dates, so the third reading says the pull
 * held none for that code — never that the agent has no service
 */
export function serviceLabel(service: NewAgent["service"]): string {
	if (!service) return "No date in this pull";
	return service.dateTerminated
		? `Left ${longDayLabel(service.dateTerminated)}`
		: `Appointed ${longDayLabel(service.dateAppointed)}`;
}

/** how much of this pull one product sold, beside its row: `1 in this pull`, `11 in this pull` */
export function pullRowCount(rows: number): string {
	return `${rows} in this pull`;
}

/** the parts of a line joined as she would say them: `a`, `a and b`, `a, b and c` */
function joined(parts: string[]): string {
	const last = parts.at(-1) ?? "";
	return parts.length < 2
		? last
		: `${parts.slice(0, -1).join(", ")} and ${last}`;
}

/** under the three slots: the agent list stands alone, the cross-checked pair does not */
export const SLOTS_TAIL =
	"Add at least one file. NAP and Policies Issued have to go in together.";

/**
 * the held draft's line, which says where it is being kept as much as when it was started. a draft
 * outliving its day is ordinary — staged on a friday, saved on a monday — so once it has, the day
 * comes with the time. `toDateString` compares in her own zone, which is the one both readings are
 * formatted in
 */
export function keptSinceLabel(stagedAt: string, now = new Date()): string {
	const at = new Date(stagedAt);
	const when =
		at.toDateString() === now.toDateString()
			? shortTimeLabel(at)
			: `${shortTimeLabel(at)} on ${localDayLabel(at)}`;
	return `Kept in this browser since ${when}. Nothing written yet.`;
}

/** the one thing the screen tells her about the store, and only once a write has been refused */
export const NOT_KEPT =
	"This browser will not keep the draft. Finish the import in this tab — closing it loses what you have staged.";

/**
 * a file that read cleanly but was chosen into another report's slot. not a failure: nothing is
 * wrong with the workbook, so it is named for where it belongs rather than through `failureMessage`
 */
export function wrongSlotMessage(
	name: string,
	read: ReportType,
	slot: ReportType,
): string {
	// no article in front of either name: "is the NAP" leaves the article hanging on an acronym
	return `${name} is ${REPORT_NAME[read]}, not ${REPORT_NAME[slot]}. Nothing was sent.`;
}

/** the press that puts a wrongly-chosen file in the slot it belongs to */
export function moveToSlotLabel(report: ReportType): string {
	return `Put it in the ${REPORT_NAME[report]} slot`;
}

/** a read-only list's footer, naming the staged files its rows were read off */
export function readFromLabel(fileNames: string[]): string {
	return `Read from ${joined(fileNames)}`;
}

/** the date cross-check's strip heading */
export function datesDifferHeading(count: number): string {
	return `The two files date ${policyCount(count)} differently`;
}

/** the second cross-check's strip heading, the same shape as the first */
export function unreportedHeading(count: number): string {
	return `The NAP file has not reported ${policyCount(count)} yet`;
}

/**
 * the empty half of the cross-check pair, in its own slot. the two files are each other's only
 * check (spec/import.md §Cross-check on NAP), so one staged alone is a draft with a hole in it
 * rather than an observation about what the checks did
 */
export function pairNeedsBothFiles(missing: ReportType): string {
	const held = missing === "NAP" ? "POLICIES_ISSUED" : "NAP";
	return `Add this file too. The two are checked against each other, and ${REPORT_NAME[held]} on its own is not checked at all.`;
}

/** at the press, while a slot below is refusing: the slot carries the detail, this the reason */
export function saveNeedsFiles(missing: ReportType[]): string {
	const names = missing.map((report) => REPORT_NAME[report]);
	return `Add the ${joined(names)} file before saving.`;
}

/** the coverage note's heading: the staged files were not all pulled over the same window */
export const COVERAGE_DIFFERS_HEADING = "The files cover different dates";

/** its body, which names the span they share or says there is none */
export function coverageOverlapNote(overlap: CoverageWindow | null): string {
	return overlap
		? `They were pulled over different windows, and only ${coverageLabel(overlap)} is in all of them.`
		: "They were pulled over different windows, and no date is in all of them.";
}

/** the step a running Save is on, written into the line beside the press as each one starts */
export function savingStepLabel(step: ReportType | "choices"): string {
	return step === "choices"
		? "Adding the new agents and plans…"
		: `Importing ${REPORT_NAME[step]}…`;
}

/**
 * the choices call never reached the server, so no file was sent either: the codes the imports
 * would be refused for are exactly the ones it was going to add
 */
export const SAVE_DID_NOT_START =
	"The save did not start. The new agents and plans could not be sent, so no file was imported either. Nothing was changed — press Save again.";

/** a run with an unsent step. every endpoint is re-runnable and the choices call adds nothing twice */
export const SAVE_AGAIN =
	"Not everything went. Your draft is still here — press Save again.";

/**
 * what a finished import says for itself once the press that started it is gone: which reports went
 * in, and the figures behind them. only a report that applied is one that went in — a complete run
 * is one where every call was answered, and a stale pull refusing itself is an answer — so a run
 * that applied nothing has nothing to say and returns null.
 */
export function importedToast(
	outcomes: ImportOutcome[],
): { title: string; body?: string } | null {
	const names: string[] = [];
	const figures: string[] = [];
	for (const outcome of outcomes) {
		switch (outcome.kind) {
			case "unsent":
				break;
			case "nap": {
				if (!outcome.result.ok) break;
				names.push(REPORT_NAME.NAP);
				const { added, updated, removed } = outcome.result.applied;
				figures.push(
					`${REPORT_NAME.NAP}: ${policyCount(added.length)} added · ${updated.length} changed · ${removed.length} removed.`,
				);
				break;
			}
			case "agent-list":
				// the seats whose dates moved are a finding, and findings stay in the block below
				if (outcome.result.ok) names.push(REPORT_NAME.AGENT_LIST);
				break;
			case "policies-issued":
				names.push(REPORT_NAME.POLICIES_ISSUED);
				figures.push(
					`${REPORT_NAME.POLICIES_ISSUED}: ${policyCount(outcome.result.stored)} stored.`,
				);
				break;
		}
	}
	if (names.length === 0) return null;
	return {
		title: `${joined(names)} imported`,
		body: figures.length > 0 ? figures.join(" ") : undefined,
	};
}
