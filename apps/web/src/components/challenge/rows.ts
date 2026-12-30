import * as z from "zod";
import type {
	CatalogueActivity,
	Occupation,
} from "@/activity/catalogue.server";
import { rowDials } from "@/challenge/challenge-inputs";
import type { ChallengeRowDetail } from "@/challenge/compose-challenge.server";
import type { RowClient } from "@/challenge/row-clients.server";
import type {
	ChallengeScore,
	RowRule,
} from "@/challenge/score-challenge.server";
import { formatPoints } from "@/components/agent/format";
import { pesoLabel, wholePesoLabel } from "@/components/import/format";
import { SALES_STEP_LABEL } from "@/components/um/sales-steps";
import type { ChallengeStep } from "@/db/schema";

/**
 * a step base by name: the sales funnel's five, and the recruitment funnel's career preview, named
 * for what it counts — the recruits who signed up from a member's own link
 */
export const CHALLENGE_STEP_LABEL: Record<ChallengeStep, string> = {
	...SALES_STEP_LABEL,
	"career-preview": "Career previews attended",
};

/**
 * the points a new row opens at: the first variant named that has a price of its own, else the
 * activity's — *Client servicing* has no variant and is priced on the activity. null is unpriced,
 * and the box opens empty rather than at a 0 nobody chose
 */
export function openingPoints(
	activity: CatalogueActivity,
	variantIds: readonly string[],
): number | null {
	const variants = activity.axes.flatMap((axis) => axis.variants);
	for (const id of variantIds) {
		const own = variants.find((one) => one.id === id)?.defaultPoints;
		if (own !== null && own !== undefined) return own;
	}
	return activity.defaultPoints;
}

/** what a composed row pays for, as its first cell reads: the step or activity, then its details */
export function rowBaseName(
	row: ChallengeRowDetail,
	/** the unit's list, which names the occupation a row's clients hold */
	occupations: readonly Occupation[],
): {
	name: string;
	/** the row's own details, each a chip: its variants, which clients, then what its rule narrows */
	details: string[];
} {
	return {
		// an activity base always joins a name; the fallback only covers a row read mid-delete
		name:
			row.funnelStep === null
				? (row.activityName ?? "Removed activity")
				: CHALLENGE_STEP_LABEL[row.funnelStep],
		details: [
			...row.variants.map((variant) => variant.name),
			...clientChips(row.client, occupations),
			...ruleChips(row.rule, row.forEveryN),
		],
	};
}

/**
 * a rule as the row's chips: the days it counts, the api floor. counting days reads
 * with *for every*: every 5 is 5 different days, and every 1 is at most one a day
 */
export function ruleChips(rule: RowRule, forEveryN: number | null): string[] {
	const chips: string[] = [];
	if (rule.countDays)
		chips.push(
			forEveryN !== null && forEveryN > 1
				? `on ${formatPoints(forEveryN)} different days`
				: "once a day",
		);
	if (rule.minApi !== null)
		chips.push(`API ≥ ${apiLabel(rule.minApi)} per case`);
	return chips;
}

/**
 * which clients a row pays for, as its chips: the occupation as the unit's list spells it, how far
 * they got and what never happened as one chip — `presented, never closed`, a step's id being its
 * past tense — and how long they have been quiet
 */
export function clientChips(
	client: RowClient | null,
	occupations: readonly Occupation[],
): string[] {
	if (client === null) return [];
	const chips: string[] = [];
	const job = occupations.find((one) => one.id === client.occupationId);
	if (job) chips.push(job.name);
	const { reachedStep, neverStep } = client;
	if (reachedStep !== null && neverStep !== null)
		chips.push(`${reachedStep}, never ${neverStep}`);
	else if (reachedStep !== null) chips.push(`already ${reachedStep}`);
	else if (neverStep !== null) chips.push(`never ${neverStep}`);
	if (client.idleDays !== null)
		chips.push(`quiet ${formatPoints(client.idleDays)}+ days`);
	return chips;
}

/** centavos as the um typed the floor: whole pesos unless a centavo was typed */
const apiLabel = (centavos: number) =>
	centavos % 100 === 0
		? wholePesoLabel(centavos / 100)
		: pesoLabel(centavos / 100);

/** the challenge-wide window as the chip every row carries: `first 30 days from coded` */
export const firstDaysChip = (days: number) =>
	days === 1
		? "first day from coded"
		: `first ${formatPoints(days)} days from coded`;

const API_FLOOR = "Enter the API in pesos, above 0";

/**
 * the api floor's box, typed in pesos with or without its commas and sign, as the centavos the rule
 * stores; empty is no floor. `₱36,000` is 3600000 exactly: the pesos are read as text, never as a float
 */
export const minApiText = z
	.string()
	.trim()
	.transform((text) => text.replace(/[₱,\s]/g, ""))
	.transform((text) => {
		if (text === "") return null;
		const typed = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
		if (typed === null) return Number.NaN;
		return Number(typed[1]) * 100 + Number((typed[2] ?? "").padEnd(2, "0"));
	})
	.pipe(
		z
			.int(API_FLOOR)
			.min(1, API_FLOOR)
			.max(100_000_000_000, API_FLOOR)
			.nullable(),
	);

/** a stored floor back into its box, in pesos */
export const minApiBox = (centavos: number | null): string =>
	centavos === null
		? ""
		: centavos % 100 === 0
			? String(centavos / 100)
			: (centavos / 100).toFixed(2);

/** a box's text as the dial it stands for: empty is no such dial, and junk stays junk for the check to refuse */
const dialText = z
	.string()
	.trim()
	.transform((text) => (text === "" ? null : Number(text)));

/** the four boxes of a row, as typed, checked by the endpoint's own rules */
export const dialsForm = z.object({
	pointsEach: dialText.pipe(rowDials.shape.pointsEach),
	forEveryN: dialText.pipe(rowDials.shape.forEveryN),
	dailyCap: dialText.pipe(rowDials.shape.dailyCap),
	totalCap: dialText.pipe(rowDials.shape.totalCap),
});

export type DialsText = z.input<typeof dialsForm>;
export type Dials = z.output<typeof dialsForm>;

/** a stored dial back into its box; a null opens empty */
export const asText = (value: number | null): string =>
	value === null ? "" : String(value);

export const dialsText = (dials: {
	pointsEach: number | null;
	forEveryN: number | null;
	dailyCap: number | null;
	totalCap: number | null;
}): DialsText => ({
	pointsEach: asText(dials.pointsEach),
	forEveryN: asText(dials.forEveryN),
	dailyCap: asText(dials.dailyCap),
	totalCap: asText(dials.totalCap),
});

const positiveWhole = (text: string): number | null => {
	const value = Number(text.trim());
	return text.trim() !== "" && Number.isInteger(value) && value > 0
		? value
		: null;
};

/**
 * what a cap in points comes to in logged activities, so the um can see whether it says what he
 * meant: 6 points a day at 3 each is 2 a day. the cap truncates points, so a cap between payouts
 * pays part of the next one. null while any box it reads is empty or unreadable
 */
export function capReach(
	text: { cap: string; pointsEach: string; forEveryN: string },
	per: "day" | "all",
): string | null {
	const cap = positiveWhole(text.cap);
	const each = positiveWhole(text.pointsEach);
	if (cap === null || each === null) return null;
	const batch =
		text.forEveryN.trim() === "" ? 1 : positiveWhole(text.forEveryN);
	if (batch === null) return null;
	const whole = Math.floor(cap / each) * batch;
	const when = per === "day" ? " a day" : " in all";
	const next = batch === 1 ? "one" : formatPoints(batch);
	if (whole === 0) return `Pays part of the first ${next}${when}.`;
	const part =
		cap % each === 0
			? ""
			: `, and part of the next${batch === 1 ? "" : ` ${next}`}`;
	return `Up to ${formatPoints(whole)}${when}${part}.`;
}

const pointsLabel = (points: number) =>
	`${formatPoints(points)} ${points === 1 ? "pt" : "pts"}`;

/**
 * a row as the poster prints it: `3 pts every FB post (max 6 pts a day)`, or with a batch and a
 * total `10 pts every 25 Approached (max 10 pts)`. null until the points are a whole number above
 * 0, or while *for every* holds something that is not; a cap that is not reads as no cap
 */
export function posterLine(text: {
	name: string;
	pointsEach: string;
	forEveryN: string;
	dailyCap: string;
	totalCap: string;
}): string | null {
	const each = positiveWhole(text.pointsEach);
	const batch =
		text.forEveryN.trim() === "" ? 1 : positiveWhole(text.forEveryN);
	if (each === null || batch === null) return null;
	const every = batch === 1 ? text.name : `${formatPoints(batch)} ${text.name}`;
	const daily = positiveWhole(text.dailyCap);
	const total = positiveWhole(text.totalCap);
	const max =
		daily !== null && total !== null
			? ` (max ${pointsLabel(daily)} a day, ${pointsLabel(total)} in total)`
			: daily !== null
				? ` (max ${pointsLabel(daily)} a day)`
				: total !== null
					? ` (max ${pointsLabel(total)})`
					: "";
	return `${pointsLabel(each)} every ${every}${max}`;
}

/** one row of the challenge summed over its members: how much it counted, and what it paid */
export interface RowTake {
	rowId: string;
	count: number;
	points: number;
}

export function rowTakes(score: ChallengeScore): Map<string, RowTake> {
	const takes = new Map<string, RowTake>();
	for (const member of score.members)
		for (const row of member.rows) {
			const take = takes.get(row.rowId) ?? {
				rowId: row.rowId,
				count: 0,
				points: 0,
			};
			take.count += row.count;
			take.points += row.points;
			takes.set(row.rowId, take);
		}
	return takes;
}
