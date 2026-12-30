import { and, count, eq, gte, lte, sql } from "drizzle-orm";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	persistencyEntry,
	plan,
	snapshotAgent,
	user,
} from "@/db/schema";
import { serviceEnd } from "@/home/unit-activity.server";
import { monthOf } from "@/lib/manila-month";
import {
	type SalesTargetRow,
	type SalesTargets,
	salesTargetRows,
	targetsInForce,
} from "@/settings/sales-targets.server";
import { perUnit, toCentavo } from "./money";
import { ACTIVE_AGENT_API } from "./thresholds";

/** which window the toggle picked (spec/product.md §5, Performance) */
export type PerformanceScope = "month" | "year" | "custom";

/**
 * the toggle's position and the manila day the screen is read on. `date` is today on every scope:
 * the rolling-year active count, persistency, tenure and the target in force read it, not the span
 */
export type PerformanceView =
	| {
			scope: "month" | "year";
			/** manila yyyy-mm-dd */
			date: string;
	  }
	| {
			scope: "custom";
			/** manila yyyy-mm-dd */
			date: string;
			/** manila yyyy-mm-dd, whole days, both ends inside the span */
			from: string;
			to: string;
	  };

/** issued api and case credit over some window */
export interface Figures {
	api: number;
	cases: number;
}

/** a window of manila dates, both ends inside it */
export interface DateSpan {
	start: string;
	end: string;
}

export interface TeamTarget {
	/** the team monthly target in force for the viewed month */
	monthly: number;
	/** months the target spans: one, january through the viewed month, or none on a custom span */
	months: number;
	/**
	 * what the period's api is read against: each covered month at the target that month was
	 * actually run under, which is `monthly × months` only while the target never moved. a target
	 * raised in july must not re-price january — *Edit targets* promises past months keep theirs
	 */
	total: number;
	/** the per-agent monthly target in force, which *Edit targets* opens on */
	perAgentMonthly: number;
}

export interface ActiveAgents {
	/** agent codes past the threshold over the window */
	count: number;
	/** the twelve calendar months ending with the viewed one */
	window: DateSpan;
	/**
	 * the earliest month any nap pull covers, yyyy-mm; null where nothing is imported. later than
	 * the window's start means the count is partial, and the screen says *since January*
	 */
	coveredFrom: string | null;
}

export interface Performance {
	/** what the toggle's figures cover: the viewed month, january through the viewed day, or the span picked */
	period: DateSpan;
	total: Figures;
	target: TeamTarget;
	activeAgents: ActiveAgents;
	/** the period's api over the active agents; null where none is, which reads blank */
	averageApi: number | null;
	/** the period's api over its own cases; null where it credited none */
	averageCaseSize: number | null;
	byPlan: SalesByPlan;
	/** agents inside six months of their appointment date, judged as of the day being viewed */
	rookies: TenureSide;
	everyoneElse: TenureSide;
	production: Production;
	/** null where no month up to the viewed one carries an entry, which the screen reads as *not entered* */
	persistency: Persistency | null;
	/** january to december of the year the period ends in, whatever the toggle says */
	chart: ChartMonth[];
	/** the newest nap pull covering the period, manila yyyy-mm-dd; null where none does */
	asOf: string | null;
	/** the days a custom span may be picked from; null before anything is imported */
	bounds: Bounds | null;
}

/** the imported data's reach, manila yyyy-mm-dd, both ends inside */
export interface Bounds {
	earliest: string;
	latest: string;
}

/** one month on the Jan–Dec chart: this year against last year, over the target */
export interface ChartMonth {
	/** yyyy-mm of the viewed year */
	month: string;
	/** issued api that month; null where no pull covers it — a gap, not a zero (spec/metrics.md) */
	api: number | null;
	/** the same month of the year before, on the same rule */
	lastYear: number | null;
	/** the monthly target in force for the month: the team's on the um's chart, a head's on an agent's */
	target: number;
}

/** the unit's persistency, off the newest month the admin has typed anything into */
export interface Persistency {
	/** manila yyyy-mm */
	month: string;
	/** the plain mean of that month's rates — nothing in the data weights them */
	rate: number;
	/** agents in force that month with no rate typed for it */
	notEntered: number;
}

/** one side of the rookie split: how many agents it holds and what they wrote over the period */
export interface TenureSide {
	agents: number;
	api: number;
}

/** one agent in *Production by agent*: the table reads `own`, Roots draws the tree off `subtree` and `directs` */
export interface ProductionNode {
	agentCode: string;
	/** the carrier's own spelling, else the bare code */
	name: string;
	/** what this agent wrote themselves — the table's row, and their dot in Roots */
	own: Figures;
	/** this agent plus everyone under them — the line up to their parent in Roots, and a leader's written total */
	subtree: Figures;
	/** everyone beneath them at every level */
	below: number;
	/** their termination date has arrived; only a period reaching back before it carries them at all */
	terminated: boolean;
	/** the people directly under them, a to z */
	directs: ProductionNode[];
}

export interface Production {
	/**
	 * the reports-to tree. the um sits beside their own directs rather than over them, as on the
	 * team table, so the top level is the unit's leaders and the um's own row
	 */
	tree: ProductionNode[];
	/** every agent's own figures summed: the table's footer, and the denominator of its shares */
	total: Figures;
}

export interface PlanSales {
	/** the carrier's contract type code */
	napCode: string;
	/** the plan's full name, else the bare code. the short name is issued sales' reading, not this one */
	label: string;
	api: number;
}

export interface SalesByPlan {
	/** the largest few by api, largest first */
	plans: PlanSales[];
	/** the *Everything else* row's api; null where nothing fell below the named few */
	rest: number | null;
}

/**
 * the um's performance screen: pru's own production for the unit over the period the toggle picked,
 * summed from the stored nap rows at read time (spec/metrics.md §Performance — UM)
 */
export async function readPerformance(
	db: Db,
	view: PerformanceView,
): Promise<Performance> {
	const period = periodOf(view);
	const month = monthOf(view.date);
	const rolling = rollingYear(view.date);
	const year = Number(period.end.slice(0, 4));
	const [
		sales,
		targets,
		rolled,
		pulls,
		plans,
		agents,
		[manager],
		entered,
		monthly,
	] = await db.batch([
		periodRows(db, period),
		salesTargetRows(db),
		agentTotals(db, rolling),
		pullRows(db),
		planNames(db),
		agentRows(db),
		umRow(db),
		newestPersistencyRows(db, month),
		monthTotals(db, {
			start: `${year - 1}-01-01`,
			end: `${year}-12-31`,
		}),
	]);
	const roster = agents.filter((row) => inForceOver(row, period));

	const total = { api: 0, cases: 0 };
	for (const sale of sales) {
		total.api += sale.api;
		total.cases += sale.ccCredit;
	}
	total.api = toCentavo(total.api);

	const { teamMonthly, perAgentMonthly } = targetsInForce(targets, month);
	const months = targetMonths(view);

	const covered = pulls.filter((pull) => pull.agents > 0);
	// the rolled totals are a bare group-by over the nap rows, so they carry codes the period's
	// roster has let go of. a leaver leaves the active count and the average's divisor from their
	// termination date (spec/domain.md §4 Termination) — the same roster the tenure and production
	// reads beside them are taken over
	const inForce = new Set(roster.map((row) => row.agentCode));
	const active = rolled.filter(
		(row) =>
			inForce.has(row.agentCode) && toCentavo(row.api) >= ACTIVE_AGENT_API,
	).length;

	return {
		period,
		total,
		averageApi: perUnit(total.api, active),
		averageCaseSize: perUnit(total.api, total.cases),
		byPlan: salesByPlan(sales, plans),
		...byTenure(roster, sales, view.date),
		persistency: unitPersistency(entered, agents),
		production: productionByAgent(
			roster,
			agents,
			sales,
			manager?.agentCode ?? null,
			view.date,
		),
		target: {
			monthly: teamMonthly,
			months,
			total: targetOver(targets, month, months, "teamMonthly"),
			perAgentMonthly,
		},
		activeAgents: {
			count: active,
			window: rolling,
			coveredFrom: earliestMonth(covered),
		},
		chart: chartYear(year, monthly, covered, targets, "teamMonthly"),
		asOf: newestPullOver(pulls, period),
		bounds: boundsOf(pulls),
	};
}

export type PullRow = Awaited<ReturnType<typeof pullRows>>[number];

/** whether a pull's coverage window reaches into a span of manila dates */
const reaches = (pull: PullRow, span: DateSpan) =>
	pull.from <= span.end && pull.to >= span.start;

/**
 * the as-of line: the latest pull date among the nap pulls whose window overlaps the period. a
 * snapshot has no `as_of` column because the window's end date *is* the pull date (spec/import.md
 * §The date range is the pull date), and no date is read off the rows themselves
 */
export function newestPullOver(
	pulls: readonly PullRow[],
	period: DateSpan,
): string | null {
	let newest: string | null = null;
	for (const pull of pulls) {
		if (!reaches(pull, period)) continue;
		if (newest === null || pull.to > newest) newest = pull.to;
	}
	return newest;
}

/**
 * the earliest day and the latest pull date among the pulls that reached anyone: the custom
 * picker's range. a pull that reached nobody says nothing about its window, as on the chart
 */
export function boundsOf(pulls: readonly PullRow[]): Bounds | null {
	let bounds: Bounds | null = null;
	for (const pull of pulls) {
		if (pull.agents === 0) continue;
		if (bounds === null) bounds = { earliest: pull.from, latest: pull.to };
		if (pull.from < bounds.earliest) bounds.earliest = pull.from;
		if (pull.to > bounds.latest) bounds.latest = pull.to;
	}
	return bounds;
}

/**
 * january to december of the year the period ends in against the same months of the year before.
 * a month no pull covered has no figure at all and the line breaks over it; a covered month nothing
 * was sold in is a real zero (spec/metrics.md §Performance — UM, Monthly API chart)
 */
export function chartYear(
	year: number,
	monthly: readonly { month: string; api: number }[],
	covered: readonly PullRow[],
	targets: readonly SalesTargetRow[],
	drawn: keyof SalesTargets,
): ChartMonth[] {
	const sold = new Map(monthly.map((row) => [row.month, toCentavo(row.api)]));
	const reading = (month: string) =>
		covered.some((pull) => reaches(pull, monthSpan(month)))
			? (sold.get(month) ?? 0)
			: null;
	return Array.from({ length: 12 }, (_, index) => {
		const month = `${year}-${String(index + 1).padStart(2, "0")}`;
		return {
			month,
			api: reading(month),
			lastYear: reading(`${year - 1}-${month.slice(5, 7)}`),
			target: targetsInForce(targets, month)[drawn],
		};
	});
}

type RosterRow = Awaited<ReturnType<typeof agentRows>>[number];

type PersistencyRow = Awaited<ReturnType<typeof newestPersistencyRows>>[number];

/**
 * the newest month anything was typed into, and how the unit read that month. the rate is the mean
 * of the rates entered, never of the roster — an agent with no entry is *not entered*, which is
 * neither 0% nor last month's rate (spec/metrics.md §2). an agent out of force that month — an
 * inactive one still gets a rate typed — is neither in the mean nor not entered; null where only
 * such agents carry an entry
 */
function unitPersistency(
	entered: readonly PersistencyRow[],
	agents: readonly RosterRow[],
): Persistency | null {
	const month = entered[0]?.month;
	if (month === undefined) return null;
	const span = monthSpan(month);
	const inForce = new Set(
		agents.filter((row) => inForceOver(row, span)).map((row) => row.agentCode),
	);
	const counted = entered.filter((row) => inForce.has(row.agentCode));
	if (counted.length === 0) return null;
	const typed = new Set(counted.map((row) => row.agentCode));
	const total = counted.reduce((sum, row) => sum + row.rate, 0);
	return {
		month,
		rate: total / counted.length,
		notEntered: [...inForce].filter((code) => !typed.has(code)).length,
	};
}

/** how long an agent stays a rookie (spec/metrics.md §Performance — UM) */
const ROOKIE_MONTHS = 6;

/** the earliest appointment date that is still a rookie's as of this manila date */
export const rookieCutoff = (asOf: string) =>
	monthsBeforeDate(asOf, ROOKIE_MONTHS);

/** an agent whose appointment date is unknown is not a rookie: a missing date is not a young one */
export const isRookie = (appointmentDate: string | null, cutoff: string) =>
	appointmentDate !== null && appointmentDate >= cutoff;

/**
 * the roster split by tenure. tenure is a live fact, so it is read as of the day being viewed
 * rather than as of the period's start — the same agents are rookies under both toggle positions
 */
function byTenure(
	roster: readonly RosterRow[],
	sales: readonly PeriodRow[],
	date: string,
): { rookies: TenureSide; everyoneElse: TenureSide } {
	const cut = rookieCutoff(date);
	const rookies: TenureSide = { agents: 0, api: 0 };
	const everyoneElse: TenureSide = { agents: 0, api: 0 };
	const sides = new Map<string, TenureSide>();
	for (const row of roster) {
		const side = isRookie(row.appointmentDate, cut) ? rookies : everyoneElse;
		side.agents += 1;
		sides.set(row.agentCode, side);
	}
	for (const sale of sales) {
		const side = sides.get(sale.agentCode);
		// production credited to a code no agent row carries belongs to neither side
		if (side) side.api += sale.api;
	}
	rookies.api = toCentavo(rookies.api);
	everyoneElse.api = toCentavo(everyoneElse.api);
	return { rookies, everyoneElse };
}

/** the manila date `count` months before this one, the day clamped where the month is shorter */
function monthsBeforeDate(date: string, count: number): string {
	const month = monthsBack(monthOf(date), count);
	const day = Math.min(Number(date.slice(8, 10)), lastDayOf(month));
	return `${month}-${String(day).padStart(2, "0")}`;
}

/** a whole manila month as a window of dates, both ends inside it */
export const monthSpan = (month: string): DateSpan => ({
	start: `${month}-01`,
	end: `${month}-${lastDayOf(month)}`,
});

/** the last day of a yyyy-mm; day 0 of the month after it is the last day of this one */
const lastDayOf = (month: string) =>
	new Date(
		Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
	).getUTCDate();

/**
 * the reports-to tree with both readings on every node. the tree is walked from the roots down, so
 * a stored cycle — refused on write by ../db/tree.ts — is reachable from none of them and would
 * otherwise vanish; it hangs at the top level instead, as it does on the team table
 */
function productionByAgent(
	roster: readonly RosterRow[],
	agents: readonly RosterRow[],
	sales: readonly PeriodRow[],
	umCode: string | null,
	date: string,
): Production {
	const earned = new Map<string, Figures>();
	for (const sale of sales) {
		const figures = earned.get(sale.agentCode) ?? { api: 0, cases: 0 };
		figures.api += sale.api;
		figures.cases += sale.ccCredit;
		earned.set(sale.agentCode, figures);
	}

	// one sort over every agent, so each level comes out ordered as the walk below fills it
	const ordered = [...roster].sort((a, b) =>
		nameOf(a).localeCompare(nameOf(b)),
	);
	const byCode = new Map<string, ProductionNode>();
	for (const row of ordered) {
		const own = earned.get(row.agentCode) ?? { api: 0, cases: 0 };
		byCode.set(row.agentCode, {
			agentCode: row.agentCode,
			name: nameOf(row),
			own: { api: toCentavo(own.api), cases: own.cases },
			subtree: { api: own.api, cases: own.cases },
			below: 0,
			// the mark the year-to-date table prints beside the name
			terminated: row.terminationDate !== null && row.terminationDate <= date,
			directs: [],
		});
	}

	// an upline off the period's roster — inactive, terminated, not yet appointed — hands their
	// directs up to their own upline, as the team table does (decisions.md, the inactive rows)
	const reportsTo = new Map(
		agents.map((row) => [row.agentCode, row.reportsTo]),
	);
	const drawnUpline = (code: string): string | null => {
		const passed = new Set<string>();
		let upline = reportsTo.get(code) ?? null;
		while (upline !== null && upline !== umCode && !byCode.has(upline)) {
			if (passed.has(upline)) return null;
			passed.add(upline);
			upline = reportsTo.get(upline) ?? null;
		}
		return upline;
	};

	const children = new Map<string, ProductionNode[]>();
	const roots: ProductionNode[] = [];
	for (const row of ordered) {
		const node = byCode.get(row.agentCode);
		if (!node) continue;
		const parent = drawnUpline(row.agentCode);
		// the um heads the unit rather than sitting in it, so their directs head the table
		if (parent === null || parent === umCode) {
			roots.push(node);
			continue;
		}
		const siblings = children.get(parent);
		if (siblings) siblings.push(node);
		else children.set(parent, [node]);
	}

	const placed = new Set<ProductionNode>();
	const attach = (node: ProductionNode): boolean => {
		if (placed.has(node)) return false;
		placed.add(node);
		for (const child of children.get(node.agentCode) ?? []) {
			if (attach(child)) node.directs.push(child);
		}
		node.subtree.api = toCentavo(
			node.directs.reduce(
				(api, direct) => api + direct.subtree.api,
				node.subtree.api,
			),
		);
		node.subtree.cases = node.directs.reduce(
			(cases, direct) => cases + direct.subtree.cases,
			node.subtree.cases,
		);
		node.below = node.directs.reduce(
			(below, direct) => below + 1 + direct.below,
			0,
		);
		return true;
	};

	const tree = roots.filter(attach);
	const stranded = [...byCode.values()].filter(attach);
	if (stranded.length > 0) {
		tree.push(...stranded);
		tree.sort((a, b) => a.name.localeCompare(b.name));
	}

	const total = { api: 0, cases: 0 };
	for (const node of byCode.values()) {
		total.api += node.own.api;
		total.cases += node.own.cases;
	}
	return { tree, total: { api: toCentavo(total.api), cases: total.cases } };
}

/** a code neither a seat nor the carrier names reads as the code rather than as an empty cell */
const nameOf = (row: { agentCode: string; name: string | null }) =>
	row.name ?? row.agentCode;

/** how many plans keep their own name before the rest fold together (spec/metrics.md, Product mix) */
const NAMED_PLANS = 4;

type PeriodRow = Awaited<ReturnType<typeof periodRows>>[number];

/**
 * the period's api by contract type code, largest first. a plan written and fully reversed inside
 * the period is nothing to show, so a code settling at exactly zero drops off
 */
export function salesByPlan(
	sales: readonly PeriodRow[],
	plans: readonly { napCode: string; fullName: string }[],
): SalesByPlan {
	const names = new Map(plans.map((row) => [row.napCode, row.fullName]));
	const totals = new Map<string, number>();
	for (const sale of sales) {
		totals.set(sale.napCode, (totals.get(sale.napCode) ?? 0) + sale.api);
	}
	const sorted = [...totals]
		.map(([napCode, api]) => ({
			napCode,
			label: names.get(napCode) ?? napCode,
			api: toCentavo(api),
		}))
		.filter((row) => row.api !== 0)
		.sort((a, b) => b.api - a.api || a.label.localeCompare(b.label));
	const rest = sorted.slice(NAMED_PLANS);
	return {
		plans: sorted.slice(0, NAMED_PLANS),
		rest:
			rest.length === 0
				? null
				: toCentavo(rest.reduce((sum, row) => sum + row.api, 0)),
	};
}

/** every plan's full name by its contract type code, the by-plan split's labels */
export const planNames = (db: Db) =>
	db.select({ napCode: plan.napCode, fullName: plan.fullName }).from(plan);

/** the earliest month any of these pulls reaches, yyyy-mm; null where the list is empty */
export function earliestMonth(pulls: readonly PullRow[]): string | null {
	let earliest: string | null = null;
	for (const pull of pulls) {
		if (earliest === null || pull.from < earliest) earliest = pull.from;
	}
	return earliest === null ? null : monthOf(earliest);
}

/**
 * month to date runs from the first of the viewed month, year to date from its january, custom
 * over the days picked
 */
export function periodOf(view: PerformanceView): DateSpan {
	if (view.scope === "custom") return { start: view.from, end: view.to };
	return {
		start:
			view.scope === "month"
				? `${monthOf(view.date)}-01`
				: `${view.date.slice(0, 4)}-01-01`,
		end: view.date,
	};
}

/**
 * how many months the period's target spans: one for month to date, january through the viewed
 * month for year to date, none for a custom span, which is read against no target at all
 */
export function targetMonths(view: PerformanceView): number {
	if (view.scope === "custom") return 0;
	return view.scope === "month" ? 1 : Number(view.date.slice(5, 7));
}

/** the twelve calendar months ending with the viewed one, up to the viewed day */
export const rollingYear = (date: string): DateSpan => ({
	start: `${monthsBack(monthOf(date), 11)}-01`,
	end: date,
});

/**
 * the period's target: the last `count` months ending with this one, each at the target in force
 * for that month rather than for the viewed one, so raising the target mid-year leaves the months
 * already run behind it priced as they were
 */
export function targetOver(
	targets: readonly SalesTargetRow[],
	month: string,
	count: number,
	summed: keyof SalesTargets,
): number {
	let total = 0;
	for (let back = 0; back < count; back++) {
		total += targetsInForce(targets, monthsBack(month, back))[summed];
	}
	return toCentavo(total);
}

/** the yyyy-mm `count` months before this one */
export function monthsBack(month: string, count: number): string {
	const ordinal =
		Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 - count;
	const ordinalMonth = (ordinal % 12) + 1;
	return `${Math.floor(ordinal / 12)}-${String(ordinalMonth).padStart(2, "0")}`;
}

/**
 * the whole roster with its service dates. the read filters it twice over different windows — the
 * period the toggle picked and the month persistency was entered for — and one unit's agent rows
 * are few enough that seeking each window in sql would cost more than it saved
 */
const agentRows = (db: Db) =>
	db
		.select({
			agentCode: agent.agentCode,
			name: agentDisplayName,
			reportsTo: agent.reportsTo,
			terminationDate: agent.terminationDate,
			// where the agent stops counting: the termination date, or the day before an inactive tag
			serviceEnd,
			appointmentDate: agent.appointmentDate,
		})
		.from(agent)
		.leftJoin(user, eq(user.agentCode, agent.agentCode));

/**
 * whether an agent's service overlaps a window — the same test the activity roster applies to a
 * day, read over a span. an agent who left before the period is off the table, which is why month
 * to date drops them and year to date, reaching back to january, still carries what they wrote
 */
const inForceOver = (row: RosterRow, span: DateSpan) =>
	(row.appointmentDate === null || row.appointmentDate <= span.end) &&
	(row.serviceEnd === null || row.serviceEnd >= span.start);

/**
 * every entry for the newest month at or before `month` that anything was typed into, in one
 * statement — the month is not known until it is read, and a second round trip for it would cost
 * the batch
 */
const newestPersistencyRows = (db: Db, month: string) =>
	db
		.select({
			agentCode: persistencyEntry.agentCode,
			month: persistencyEntry.month,
			rate: persistencyEntry.rate,
		})
		.from(persistencyEntry)
		.where(
			eq(
				persistencyEntry.month,
				sql`(select max(${persistencyEntry.month}) from ${persistencyEntry} where ${lte(persistencyEntry.month, month)})`,
			),
		);

/** the agent code the um's own seat carries; the table hangs their directs at the top level */
const umRow = (db: Db) =>
	db
		.select({ agentCode: user.agentCode })
		.from(user)
		.where(eq(user.role, "um"))
		.limit(1);

/** one manila month's issued api, the chart's line: the unit's, or one agent code's where given */
export const monthTotals = (db: Db, window: DateSpan, agentCode?: string) =>
	db
		.select({
			month: sql<string>`substr(${napRow.transactionDate}, 1, 7)`,
			api: sql<number>`sum(${napRow.api})`,
		})
		.from(napRow)
		.where(
			and(
				gte(napRow.transactionDate, window.start),
				lte(napRow.transactionDate, window.end),
				agentCode === undefined ? undefined : eq(napRow.agentCode, agentCode),
			),
		)
		.groupBy(sql`substr(${napRow.transactionDate}, 1, 7)`);

/** one agent code's issued api and case credit over a window: the active-agent count, and the rank */
export const agentTotals = (db: Db, window: DateSpan) =>
	db
		.select({
			agentCode: napRow.agentCode,
			api: sql<number>`sum(${napRow.api})`,
			cases: sql<number>`sum(${napRow.ccCredit})`,
		})
		.from(napRow)
		.where(
			and(
				gte(napRow.transactionDate, window.start),
				lte(napRow.transactionDate, window.end),
			),
		)
		.groupBy(napRow.agentCode);

/**
 * every stored nap pull with how many agent codes it reached. a pull that reached nobody says
 * nothing about the months in its window (spec/import.md §Applying each report), which is what
 * separates a month with no data from a covered month the unit sold nothing in
 */
export const pullRows = (db: Db) =>
	db
		.select({
			from: carrierSnapshot.coverageFrom,
			to: carrierSnapshot.coverageTo,
			agents: count(snapshotAgent.agentCode),
		})
		.from(carrierSnapshot)
		.leftJoin(snapshotAgent, eq(snapshotAgent.snapshotId, carrierSnapshot.id))
		.where(eq(carrierSnapshot.reportType, "NAP"))
		.groupBy(carrierSnapshot.id);

/** every nap row dated inside the period: the unit's, or one agent code's where given */
export const periodRows = (db: Db, period: DateSpan, agentCode?: string) =>
	db
		.select({
			agentCode: napRow.agentCode,
			napCode: napRow.contractTypeCode,
			api: napRow.api,
			ccCredit: napRow.ccCredit,
		})
		.from(napRow)
		.where(
			and(
				gte(napRow.transactionDate, period.start),
				lte(napRow.transactionDate, period.end),
				agentCode === undefined ? undefined : eq(napRow.agentCode, agentCode),
			),
		);
