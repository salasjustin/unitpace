import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { CountingSeat } from "@/auth/seat";
import type { Db } from "@/db/client";
import { agent, napRow, persistencyEntry } from "@/db/schema";
import type { ReportsToEdges } from "@/db/tree";
import { monthAfter, monthOf } from "@/lib/manila-month";
import { findMember, notDelisted } from "@/team/members";
import { readUnitTeam } from "@/team/team.server";
import { toCentavo } from "./money";
import {
	type DateSpan,
	earliestMonth,
	monthsBack,
	pullRows,
	rollingYear,
} from "./performance.server";
import {
	ACTIVE_AGENT_API,
	ACTIVE_AGENTS_GATE,
	PERSISTENCY_GATE,
	PERSONAL_PRODUCTION_GATE,
	SUBTEAM_PRODUCTION_GATE,
} from "./thresholds";

/** the months every gate is measured over */
const WINDOW_MONTHS = 12;

/** how far back the active-agent rule looks from any one month (spec/domain.md §4) */
const ACTIVE_WINDOW_MONTHS = 12;

/**
 * the months one read pulls. the active count at the window's own first month already looks a year
 * behind it, so the twelve windows overlap into one span and are folded here rather than sought
 * twelve times — the screen this lands on pays for a unit read beside it
 */
const FETCH_MONTHS = WINDOW_MONTHS + ACTIVE_WINDOW_MONTHS - 1;

/** where the window's first month sits in the fetched series */
const WINDOW_START = FETCH_MONTHS - WINDOW_MONTHS;

/** one bar on the promotion card: what the window measured, and what it is read against */
export interface PromotionGate {
	value: number;
	gate: number;
	met: boolean;
}

export interface Promotion {
	/** the agent the card is read for, echoed back */
	agentCode: string;
	/** the trailing twelve months: the first of the month eleven back, through today */
	window: DateSpan;
	/** this agent plus everyone beneath them at every level (decisions.md §Metrics) */
	subteamProduction: PromotionGate;
	/** this agent's own code alone, so it never stands above the subteam figure */
	personalProduction: PromotionGate;
	/** the mean of the twelve months' active subteam counts, to two decimals */
	activeAgents: PromotionGate;
	/** the one gate with an absent state: an agent pru has said nothing about (spec/metrics.md §2) */
	persistency: PersistencyGate;
	/** how many of the four are met, the card's *N of 4 met*. information only: pru promotes */
	met: number;
	/**
	 * the earliest month any nap pull covers, yyyy-mm; null where nothing is imported. later than
	 * the window's start means the bars are partial, and the card says *since January*
	 */
	coveredFrom: string | null;
}

/**
 * the fourth bar. a null rate is *not entered*, which is neither 0% nor last month's rate — and it
 * is not met either: the app states no eligibility, and an unknown is not a pass
 */
export interface PersistencyGate {
	rate: number | null;
	/**
	 * the manila yyyy-mm the rate was typed for, which moves with it — pru states a month at a
	 * time and the admin may be several behind, so a rate with no month reads as a claim about now
	 */
	month: string | null;
	gate: number;
	met: boolean;
}

/**
 * one agent's four promotion gates over the trailing twelve months (spec/metrics.md §1). the app
 * never decides eligibility: the bars are information, and pru promotes (spec/domain.md §4)
 */
export async function readPromotion(
	db: Db,
	agentCode: string,
	today: string,
): Promise<Promotion> {
	const window = rollingYear(today);
	const from = monthsBack(monthOf(today), FETCH_MONTHS - 1);
	const months = monthSeries(from);
	const [edges, monthly, [entered], pulls] = await db.batch([
		edgeRows(db),
		agentMonthTotals(db, { start: `${from}-01`, end: today }),
		newestEntry(db, agentCode, monthOf(window.end)),
		pullRows(db),
	]);

	const subteam = subtreeOf(reportsTo(edges), agentCode);
	const at = new Map(months.map((month, index) => [month, index]));
	// one bucket per fetched month per subteam agent, oldest first, so the fold below reads a dense
	// series rather than seeking a map twenty-three times an agent
	const buckets = new Map<string, number[]>();
	for (const row of monthly) {
		const index = at.get(row.month);
		if (index === undefined || !subteam.has(row.agentCode)) continue;
		const series =
			buckets.get(row.agentCode) ??
			Array.from({ length: FETCH_MONTHS }, () => 0);
		series[index] = row.api;
		buckets.set(row.agentCode, series);
	}

	let subteamApi = 0;
	let personalApi = 0;
	const activeAt = Array.from({ length: WINDOW_MONTHS }, () => 0);
	for (const [code, series] of buckets) {
		let rolling = 0;
		let windowApi = 0;
		for (let index = 0; index < FETCH_MONTHS; index++) {
			rolling += series[index] ?? 0;
			// one sliding twelve-month sum an agent: at every month it holds that month's own
			// active-agent window, and the tail of it is the promotion window's production
			if (index >= ACTIVE_WINDOW_MONTHS) {
				rolling -= series[index - ACTIVE_WINDOW_MONTHS] ?? 0;
			}
			if (index < WINDOW_START) continue;
			windowApi += series[index] ?? 0;
			if (toCentavo(rolling) >= ACTIVE_AGENT_API) {
				const month = index - WINDOW_START;
				activeAt[month] = (activeAt[month] ?? 0) + 1;
			}
		}
		subteamApi += windowApi;
		if (code === agentCode) personalApi = windowApi;
	}

	const active = activeAt.reduce((sum, count) => sum + count, 0);
	const gates = {
		subteamProduction: gateOf(toCentavo(subteamApi), SUBTEAM_PRODUCTION_GATE),
		personalProduction: gateOf(
			toCentavo(personalApi),
			PERSONAL_PRODUCTION_GATE,
		),
		// a mean of twelve counts is a repeating fraction as often as not, and the bar renders it
		activeAgents: gateOf(
			Math.round((active / WINDOW_MONTHS) * 100) / 100,
			ACTIVE_AGENTS_GATE,
		),
		persistency: {
			rate: entered?.rate ?? null,
			month: entered?.month ?? null,
			gate: PERSISTENCY_GATE,
			met: entered !== undefined && entered.rate >= PERSISTENCY_GATE,
		},
	};

	return {
		agentCode,
		window,
		...gates,
		met: Object.values(gates).filter((bar) => bar.met).length,
		// a pull that reached no agent code says nothing about the months in its window
		coveredFrom: earliestMonth(pulls.filter((pull) => pull.agents > 0)),
	};
}

/** the seat's own four gates, or null when it carries no agent code and pru promotes nothing of it */
export async function readPromotionAs(
	db: Db,
	seat: CountingSeat,
	today: string,
): Promise<Promotion | null> {
	return seat.agentCode === null
		? null
		: readPromotion(db, seat.agentCode, today);
}

/**
 * one agent's gates as the um reads them on agent detail; the screen's *Subteam API (12 mo)* is
 * `subteamProduction.value` (spec/metrics.md §1, Subteam API). null for a code the unit's table
 * carries no seat on — a roster code pru lists and nobody has claimed, the um's own code, which
 * heads the unit rather than sitting in it, a delisted code, and a code no line carries at all
 */
export async function readPromotionFor(
	db: Db,
	agentCode: string,
	today: string,
): Promise<Promotion | null> {
	const team = await readUnitTeam(db, today);
	const member = findMember(notDelisted(team.directs), agentCode);
	if (!member || member.status === "no_seat") return null;
	return readPromotion(db, agentCode, today);
}

const gateOf = (value: number, gate: number): PromotionGate => ({
	value,
	gate,
	met: value >= gate,
});

/** the fetched months, oldest first, from the one the span starts at */
function monthSeries(from: string): string[] {
	const months = [from];
	let month = from;
	while (months.length < FETCH_MONTHS) {
		month = monthAfter(month);
		months.push(month);
	}
	return months;
}

/**
 * the agent and everyone beneath them at every level. the stored tree is hand-set and only the
 * write path refuses a cycle (../db/tree.ts), so the walk marks what it has seen rather than
 * trusting it to be acyclic — spec/domain.md §4 bounds walks on read
 */
function subtreeOf(edges: ReportsToEdges, agentCode: string): Set<string> {
	const children = new Map<string, string[]>();
	for (const [code, parent] of edges) {
		if (parent === null) continue;
		const siblings = children.get(parent);
		if (siblings) siblings.push(code);
		else children.set(parent, [code]);
	}
	const subtree = new Set([agentCode]);
	const walking = [agentCode];
	for (const code of walking) {
		for (const child of children.get(code) ?? []) {
			if (subtree.has(child)) continue;
			subtree.add(child);
			walking.push(child);
		}
	}
	return subtree;
}

type EdgeRow = Awaited<ReturnType<typeof edgeRows>>[number];

const reportsTo = (rows: readonly EdgeRow[]): ReportsToEdges =>
	new Map(rows.map((row) => [row.agentCode, row.reportsTo]));

/**
 * the reports-to edges alone, which the subtree walk is all this read wants of the tree — the
 * team screen's nested read carries names and statuses besides
 */
const edgeRows = (db: Db) =>
	db
		.select({ agentCode: agent.agentCode, reportsTo: agent.reportsTo })
		.from(agent);

/**
 * this agent's newest typed persistency. the admin types a month at a time and may be several
 * behind, so the newest entry on or before the window's end stands as the reading
 */
const newestEntry = (db: Db, agentCode: string, month: string) =>
	db
		.select({ month: persistencyEntry.month, rate: persistencyEntry.rate })
		.from(persistencyEntry)
		.where(
			and(
				eq(persistencyEntry.agentCode, agentCode),
				lte(persistencyEntry.month, month),
			),
		)
		.orderBy(desc(persistencyEntry.month))
		.limit(1);

/** every agent code's issued api by manila month over a span, the one pass both gates fold */
const agentMonthTotals = (db: Db, span: DateSpan) =>
	db
		.select({
			agentCode: napRow.agentCode,
			month: sql<string>`substr(${napRow.transactionDate}, 1, 7)`,
			api: sql<number>`sum(${napRow.api})`,
		})
		.from(napRow)
		.where(
			and(
				gte(napRow.transactionDate, span.start),
				lte(napRow.transactionDate, span.end),
			),
		)
		.groupBy(napRow.agentCode, sql`substr(${napRow.transactionDate}, 1, 7)`);
