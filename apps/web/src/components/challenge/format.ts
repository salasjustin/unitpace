import { daysApart } from "@/lib/manila-week";

export type ChallengePhase = "upcoming" | "running" | "ended";

/** where a challenge stands on `today`; the end date is a challenge day */
export function phaseOf(
	challenge: { startDate: string; endDate: string },
	today: string,
): ChallengePhase {
	if (today < challenge.startDate) return "upcoming";
	return today > challenge.endDate ? "ended" : "running";
}

/** met is a member's own total at or past the goal's points (decisions.md §Challenges) */
export const isMet = (total: number, goal: { points: number }) =>
	total >= goal.points;

// a yyyy-mm-dd is a calendar day, not an instant: read at utc, it never drifts with the reader's zone
const atUtc = (date: string) => new Date(`${date}T00:00:00Z`);

const monthName = new Intl.DateTimeFormat("en-US", {
	month: "short",
	timeZone: "UTC",
});

const dayOf = (date: string) => atUtc(date).getUTCDate();
const monthOf = (date: string) => monthName.format(atUtc(date));
const yearOf = (date: string) => date.slice(0, 4);

/**
 * a challenge's days as the screens print them: `7–30 Sep`, `28 Sep–4 Oct`. `year` adds it once,
 * or to each end of a range that crosses one: `28 Dec 2026–3 Jan 2027`
 */
export function rangeLabel(
	start: string,
	end: string,
	{ year = false }: { year?: boolean } = {},
): string {
	const endLabel = `${dayOf(end)} ${monthOf(end)}${year ? ` ${yearOf(end)}` : ""}`;
	if (start === end) return endLabel;
	if (year && yearOf(start) !== yearOf(end))
		return `${dayOf(start)} ${monthOf(start)} ${yearOf(start)}–${endLabel}`;
	if (start.slice(0, 7) === end.slice(0, 7))
		return `${dayOf(start)}–${endLabel}`;
	return `${dayOf(start)} ${monthOf(start)}–${endLabel}`;
}

/** how far off an upcoming start is: `in 10 days` */
export function startsInLabel(start: string, today: string): string {
	const days = daysApart(today, start);
	return days === 1 ? "tomorrow" : `in ${days} days`;
}

const ordinalRule = new Intl.PluralRules("en-US", { type: "ordinal" });
const ordinalSuffix: Record<Intl.LDMLPluralRule, string> = {
	zero: "th",
	one: "st",
	two: "nd",
	few: "rd",
	many: "th",
	other: "th",
};

/** a row's place for a screen reader alone: `9th, tied`. the screens print no place and no tie */
export function placeWords(place: number, tied: boolean): string {
	const word = `${place}${ordinalSuffix[ordinalRule.select(place)]}`;
	return tied ? `${word}, tied` : word;
}

export type PrizeLine =
	| { kind: "tier"; condition: string; reward: string }
	| { kind: "line"; text: string };

/**
 * the um's prize as the challenge screens lay it out: each sentence a line, and a sentence with a
 * `: ` split into what earns it and what it pays. null where no sentence has one, so the text
 * reads as typed. the words stay the um's; only a sentence's closing period goes
 */
export function prizeLines(prize: string): PrizeLine[] | null {
	const sentences = prize
		.split(/(?<=\.)\s+|\n+/)
		.map((sentence) => sentence.trim().replace(/\.$/, ""))
		.filter((sentence) => sentence !== "");
	const lines = sentences.map((sentence): PrizeLine => {
		const colon = sentence.indexOf(": ");
		const condition = sentence.slice(0, colon).trim();
		const reward = sentence.slice(colon + 2).trim();
		return colon === -1 || condition === "" || reward === ""
			? { kind: "line", text: sentence }
			: { kind: "tier", condition, reward };
	});
	return lines.some((line) => line.kind === "tier") ? lines : null;
}

/** how far through its days a challenge is, 0 before it starts to 100 once it has ended */
export function elapsedPercent(
	start: string,
	end: string,
	today: string,
): number {
	const phase = phaseOf({ startDate: start, endDate: end }, today);
	if (phase === "upcoming") return 0;
	if (phase === "ended") return 100;
	return ((daysApart(start, today) + 1) / (daysApart(start, end) + 1)) * 100;
}
