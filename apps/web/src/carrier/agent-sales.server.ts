import type { CountingSeat } from "@/auth/seat";
import type { Db } from "@/db/client";
import { monthOf } from "@/lib/manila-month";
import {
	salesTargetRows,
	targetsInForce,
} from "@/settings/sales-targets.server";
import { perUnit, toCentavo } from "./money";
import {
	type ChartMonth,
	chartYear,
	type DateSpan,
	monthTotals,
	newestPullOver,
	type PerformanceView,
	type PullRow,
	periodOf,
	periodRows,
	planNames,
	pullRows,
	type SalesByPlan,
	salesByPlan,
	targetMonths,
	targetOver,
} from "./performance.server";

/** one agent code's carrier figures over the period the toggle picked */
export interface AgentSales {
	/** what every figure below covers: the viewed month, january through the viewed day, or the span picked */
	period: DateSpan;
	/** issued api credited to the code inside the period */
	api: number;
	/** the carrier's own case credit for the same, net of reversals */
	cases: number;
	/** the period's api over its own cases; null where it credited none */
	averageCaseSize: number | null;
	/**
	 * what the period's api is read against: the per-agent monthly target for month to date; for
	 * year to date, each month from january at the figure that month ran under; 0 on a custom span
	 */
	target: number;
	/** the per-agent monthly target in force for the viewed month, the spec's default where none is stored */
	perAgentMonthly: number;
	/** this agent's own rows over the period by contract type code, on the unit's rules */
	byPlan: SalesByPlan;
	/** january to december of the year the period ends in, this agent alone, against the per-agent target */
	chart: ChartMonth[];
	/** the newest nap pull overlapping the period, manila yyyy-mm-dd; null where none does */
	asOf: string | null;
}

/**
 * one agent's issued sales over the toggle's period, for their *Production*. the unit-wide reads
 * beside it walk the roster tree; this one knows a single code. `pulls` are the stored nap pulls
 * where the caller is already reading them, else read here
 */
export async function readAgentSales(
	db: Db,
	agentCode: string,
	view: PerformanceView,
	pulls?: PromiseLike<readonly PullRow[]>,
): Promise<AgentSales> {
	const period = periodOf(view);
	const month = monthOf(view.date);
	const year = Number(period.end.slice(0, 4));
	const [[sales, targets, plans, monthly], pulled] = await Promise.all([
		db.batch([
			periodRows(db, period, agentCode),
			salesTargetRows(db),
			planNames(db),
			monthTotals(
				db,
				{ start: `${year - 1}-01-01`, end: `${year}-12-31` },
				agentCode,
			),
		]),
		pulls ?? pullRows(db),
	]);

	let api = 0;
	let cases = 0;
	for (const sale of sales) {
		api += sale.api;
		cases += sale.ccCredit;
	}
	api = toCentavo(api);

	return {
		period,
		api,
		cases,
		averageCaseSize: perUnit(api, cases),
		target: targetOver(targets, month, targetMonths(view), "perAgentMonthly"),
		perAgentMonthly: targetsInForce(targets, month).perAgentMonthly,
		byPlan: salesByPlan(sales, plans),
		chart: chartYear(
			year,
			monthly,
			pulled.filter((pull) => pull.agents > 0),
			targets,
			"perAgentMonthly",
		),
		asOf: newestPullOver(pulled, period),
	};
}

/**
 * the same read for whoever is signed in. a seat carrying no agent code has no carrier figures at
 * all, which is not a period of nothing sold
 */
export async function readAgentSalesAs(
	db: Db,
	seat: CountingSeat,
	view: PerformanceView,
	pulls?: PromiseLike<readonly PullRow[]>,
): Promise<AgentSales | null> {
	return seat.agentCode === null
		? null
		: readAgentSales(db, seat.agentCode, view, pulls);
}
