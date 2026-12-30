import type { PerformanceScope } from "@/carrier/performance.server";
import { daysInMonth, daysThrough, monthOf } from "@/lib/manila-month";

export interface PaceInput {
	/** a custom range carries no target, so no pace */
	scope: Exclude<PerformanceScope, "custom">;
	/** the period's last day; its month closes the span the target covers */
	periodEnd: string;
	/** the period's whole target, which covers january through `periodEnd`'s month on year to date */
	target: number;
	issued: number;
	/** the newest pull's day, which the pace is read on — never today */
	asOf: string | null;
}

export interface Pace {
	/** the share of the target issued, as a percent; null without an as-of day or a target */
	reached: number | null;
	toGo: number;
	onPace: {
		amount: number;
		/** where the marker sits along the bar, as a percent of the span elapsed */
		at: number;
		daysLeft: number;
	} | null;
}

/**
 * the target spread evenly over the calendar days it covers, read on the as-of day: the viewed month
 * on month to date, january 1 through the viewed month's last day on year to date
 */
export function paceAgainst({
	scope,
	periodEnd,
	target,
	issued,
	asOf,
}: PaceInput): Pace {
	const toGo = Math.max(0, target - issued);
	if (asOf === null || target === 0)
		return { reached: null, toGo, onPace: null };

	const month = monthOf(periodEnd);
	const spanStart =
		scope === "month" ? `${month}-01` : `${periodEnd.slice(0, 4)}-01-01`;
	const spanEnd = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
	const span = daysThrough(spanStart, spanEnd);
	const elapsed = Math.min(span, Math.max(0, daysThrough(spanStart, asOf)));

	return {
		reached: (issued / target) * 100,
		toGo,
		onPace: {
			amount: (target * elapsed) / span,
			at: (elapsed / span) * 100,
			daysLeft: span - elapsed,
		},
	};
}
