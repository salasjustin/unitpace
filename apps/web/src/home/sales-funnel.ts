import type { FunnelStep } from "@/db/schema";

/**
 * the four steps the record carries, in the order each one flows into the next. every `FunnelStep`
 * is here: an activity's step is one of these four, and the funnel's fifth card is the import's
 */
export const LOGGED_STEPS = [
	"approached",
	"presented",
	"closed",
	"submitted",
] as const satisfies readonly FunnelStep[];

/** one agent's, or the unit's, four logged steps; every step present */
export type StepCounts = Record<FunnelStep, number>;

export const NOTHING_LOGGED: StepCounts = {
	approached: 0,
	presented: 0,
	closed: 0,
	submitted: 0,
};

/**
 * the five cards the Sales tab draws. *issued* ends it and is read from the prism import rather than
 * logged by anyone, which is why it is no part of `FunnelStep`
 * (plan/activity-record/brief.md §Clients and the sales funnel)
 */
export const SALES_STEPS = [...LOGGED_STEPS, "issued"] as const;

export type SalesStep = (typeof SALES_STEPS)[number];

/** one card: the step's count and how much of the step above it reached this one */
export interface StepHop<Step extends string> {
	step: Step;
	count: number;
	/** this step over the step before it, percent; null on the first and wherever that step counted nothing */
	conversionPercent: number | null;
}

export type SalesFunnelStep = StepHop<SalesStep>;

/** each step in `order` over the step before it */
function hops<Step extends string>(
	order: readonly Step[],
	counts: Record<Step, number>,
): StepHop<Step>[] {
	return order.map((step, index) => {
		const above = index === 0 ? undefined : order[index - 1];
		const before = above === undefined ? 0 : counts[above];
		return {
			step,
			count: counts[step],
			// a hop off a step that counted nothing has no reading at all, which is not 0%
			conversionPercent: before === 0 ? null : (counts[step] / before) * 100,
		};
	});
}

/** the five cards, each hop over the step it came from */
export function salesFunnel(
	logged: StepCounts,
	issued: number,
): SalesFunnelStep[] {
	return hops(SALES_STEPS, { ...logged, issued });
}

/** the four logged steps and the one that kept least of the step above it */
export interface LoggedFunnel {
	steps: StepHop<FunnelStep>[];
	/** the weakest readable hop, earliest one wins a tie; null where no hop has a reading */
	weakestStep: FunnelStep | null;
}

/** the record's four steps as one agent's funnel, with its weakest hop */
export function loggedFunnel(counts: StepCounts): LoggedFunnel {
	const steps = hops(LOGGED_STEPS, counts);
	let weakest: { step: FunnelStep; rate: number } | undefined;
	for (const { step, conversionPercent } of steps) {
		if (conversionPercent === null) continue;
		if (weakest === undefined || conversionPercent < weakest.rate)
			weakest = { step, rate: conversionPercent };
	}
	return { steps, weakestStep: weakest?.step ?? null };
}

/** the four counts summed down a list of agents */
export function stepSums(field: readonly { counts: StepCounts }[]): StepCounts {
	const sums = { ...NOTHING_LOGGED };
	for (const { counts } of field)
		for (const step of LOGGED_STEPS) sums[step] += counts[step];
	return sums;
}
