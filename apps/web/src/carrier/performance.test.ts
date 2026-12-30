import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	persistencyEntry,
	plan,
	salesTarget,
	snapshotAgent,
	user,
} from "@/db/schema";
import { saveSalesTargets } from "@/settings/sales-targets.server";
import { startD1 } from "@/testing/d1";
import { readPerformance } from "./performance.server";
import { savePersistencyMonth } from "./persistency.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const UM = "seat-um";
const ALEX = "70180023";
const TERESITA = "70106990";
const KARINA = "70106991";
const MIA = "70106992";
/** left the unit in may, so year to date still holds what she wrote */
const ROLLY = "70106993";
/** appointed inside the six months before the viewed day */
const ROOKIE = "70106994";

/** the day every reading below is taken on */
const TODAY = "2026-09-15";

const MONTH = { scope: "month", date: TODAY } as const;
const YEAR = { scope: "year", date: TODAY } as const;

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(snapshotAgent),
		db.delete(carrierSnapshot),
		db.delete(persistencyEntry),
		db.delete(plan),
		db.delete(salesTarget),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(user).values({
		id: UM,
		name: "SANDOVAL, ALEX",
		email: "um@example.com",
		role: "um",
		status: "active",
		agentCode: ALEX,
	});
	// inserted parent-first: reports_to points at another agent row
	await db.insert(agent).values([
		{ agentCode: ALEX, name: "SANDOVAL, ALEX", appointmentDate: "2019-02-01" },
		{
			agentCode: TERESITA,
			name: "FAJARDO, TERESITA",
			reportsTo: ALEX,
			appointmentDate: "2021-05-10",
		},
		{
			agentCode: KARINA,
			name: "VILLAMOR, KARINA",
			reportsTo: TERESITA,
			appointmentDate: "2023-03-01",
		},
		{
			agentCode: MIA,
			name: "TAN, MIA",
			reportsTo: KARINA,
			appointmentDate: "2024-08-01",
		},
		{
			agentCode: ROLLY,
			name: "GARCIA, ROLLY",
			reportsTo: ALEX,
			appointmentDate: "2020-01-06",
			terminationDate: "2026-05-20",
		},
		{
			agentCode: ROOKIE,
			name: "PERALTA, KATRINA",
			reportsTo: ALEX,
			appointmentDate: "2026-06-01",
		},
	]);
	await db.insert(plan).values([
		{ napCode: "RLP", fullName: "PRULINK ASSURANCE ACCOUNT PLUS" },
		{ napCode: "PHP", fullName: "PRUHEALTH PRIME" },
		{ napCode: "PEP", fullName: "PRULINK ELITE PROTECTOR 10" },
		{ napCode: "PXP", fullName: "PRULINK EXACT PROTECTOR 10" },
	]);
});

let pulls = 0;

/** one stored nap pull over the window it covered, reaching the whole unit unless told otherwise */
async function pull(from: string, to: string, reached = true): Promise<string> {
	const id = `snap-${++pulls}`;
	await db.insert(carrierSnapshot).values({
		id,
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: from,
		coverageTo: to,
		importedBy: UM,
	});
	if (reached) {
		await db.insert(snapshotAgent).values({ snapshotId: id, agentCode: ALEX });
	}
	return id;
}

interface Sale {
	agentCode?: string;
	napCode?: string;
	date?: string;
	api?: number;
	ccCredit?: number;
}

let policies = 0;

async function sold(snapshotId: string, sales: Sale[]) {
	if (sales.length === 0) return;
	await db.insert(napRow).values(
		sales.map((sale) => ({
			policyNumber: String(10000001 + policies++),
			transactionDate: sale.date ?? "2026-09-04",
			accountType: "IS",
			contractTypeCode: sale.napCode ?? "RLP",
			agentCode: sale.agentCode ?? ALEX,
			agentName: "SANDOVAL, ALEX",
			api: sale.api ?? 60_000,
			ccCredit: sale.ccCredit ?? 1,
			snapshotId,
		})),
	);
}

/** the usual world: one pull covering the year so far, and the production under it */
const imported = (sales: Sale[]) =>
	pull("2026-01-01", TODAY).then((id) => sold(id, sales));

it("sums the month to date over the viewed month, and the year to date from january", async () => {
	await imported([
		{ date: "2026-03-09", api: 40_000, ccCredit: 1 },
		{ date: "2026-09-04", api: 26_000, ccCredit: 1 },
		{ date: "2026-09-11", api: 14_000, ccCredit: 1 },
	]);

	const month = await readPerformance(db, MONTH);
	const year = await readPerformance(db, YEAR);

	expect(month.period).toEqual({ start: "2026-09-01", end: TODAY });
	expect(month.total).toEqual({ api: 40_000, cases: 2 });
	expect(year.period).toEqual({ start: "2026-01-01", end: TODAY });
	expect(year.total).toEqual({ api: 80_000, cases: 3 });
});

it("measures the month against one month's target and the year against every month so far", async () => {
	await imported([]);

	const month = await readPerformance(db, MONTH);
	const year = await readPerformance(db, YEAR);

	expect(month.target).toEqual({
		monthly: 600_000,
		months: 1,
		total: 600_000,
		perAgentMonthly: 100_000,
	});
	expect(year.target).toEqual({
		monthly: 600_000,
		months: 9,
		total: 5_400_000,
		perAgentMonthly: 100_000,
	});
});

it("measures against the target in force for the viewed month", async () => {
	await imported([]);
	await saveSalesTargets(
		db,
		{ teamMonthly: 750_000, perAgentMonthly: 120_000 },
		"2026-09",
	);

	const { target } = await readPerformance(db, MONTH);

	expect(target).toEqual({
		monthly: 750_000,
		months: 1,
		total: 750_000,
		perAgentMonthly: 120_000,
	});
});

it("leaves the months already run behind a raised target priced as they were", async () => {
	await imported([]);
	await saveSalesTargets(
		db,
		{ teamMonthly: 750_000, perAgentMonthly: 120_000 },
		"2026-07",
	);

	const { target } = await readPerformance(db, YEAR);

	// january through june at 600k, july through september at 750k — not nine months at the newest
	expect(target.total).toBe(6 * 600_000 + 3 * 750_000);
	expect(target.months).toBe(9);
});

it("counts the agents past the twelve-month threshold, and says how far the pulls reach", async () => {
	const id = await pull("2025-09-16", TODAY);
	await sold(id, [
		{ agentCode: ALEX, date: "2025-11-02", api: 30_000 },
		{ agentCode: ALEX, date: "2026-09-04", api: 10_000 },
		{ agentCode: TERESITA, date: "2026-09-04", api: 36_000 },
		{ agentCode: KARINA, date: "2026-09-04", api: 35_999 },
		// written before the window opens, however large
		{ agentCode: MIA, date: "2025-09-20", api: 500_000 },
	]);

	const { activeAgents } = await readPerformance(db, MONTH);

	expect(activeAgents).toEqual({
		count: 2,
		window: { start: "2025-10-01", end: TODAY },
		coveredFrom: "2025-09",
	});
});

it("leaves an agent who left before the period out of the active count and its divisor", async () => {
	const id = await pull("2025-09-16", TODAY);
	await sold(id, [
		{ agentCode: ALEX, date: "2026-09-04", api: 40_000, ccCredit: 1 },
		{ agentCode: TERESITA, date: "2026-09-04", api: 40_000, ccCredit: 1 },
		// terminated in may: inside the rolling window, off the month's roster
		{ agentCode: ROLLY, date: "2026-03-09", api: 94_800, ccCredit: 1 },
	]);

	const { activeAgents, averageApi } = await readPerformance(db, MONTH);

	expect(activeAgents.count).toBe(2);
	// ₱80,000 over the two still in force, never over three
	expect(averageApi).toBe(40_000);
});

it("keeps that agent in both on the view that still counts what they wrote", async () => {
	const id = await pull("2025-09-16", TODAY);
	await sold(id, [
		{ agentCode: ALEX, date: "2026-09-04", api: 40_000, ccCredit: 1 },
		{ agentCode: TERESITA, date: "2026-09-04", api: 40_000, ccCredit: 1 },
		{ agentCode: ROLLY, date: "2026-03-09", api: 94_800, ccCredit: 1 },
	]);

	const { activeAgents, total, averageApi } = await readPerformance(db, YEAR);

	// year to date reaches back past may, so the leaver's api is in the numerator and they are in
	// the divisor beside it — the two are measured over one roster or they disagree
	expect(total.api).toBe(174_800);
	expect(activeAgents.count).toBe(3);
	expect(averageApi).toBe(58_266.67);
});

describe("an agent tagged inactive", () => {
	const tag = (inactiveSince: string) =>
		db
			.update(agent)
			.set({ inactiveSince })
			.where(eq(agent.agentCode, TERESITA));

	const teamSold = async () => {
		const id = await pull("2025-09-16", TODAY);
		await sold(id, [
			{ agentCode: ALEX, date: "2026-09-04", api: 40_000, ccCredit: 1 },
			{ agentCode: TERESITA, date: "2026-09-04", api: 40_000, ccCredit: 1 },
		]);
	};

	it("leaves the active count and the average's divisor from the tag day", async () => {
		await teamSold();
		await tag("2026-09-01");

		const { activeAgents, averageApi } = await readPerformance(db, MONTH);

		expect(activeAgents.count).toBe(1);
		// the month opens on the tag day, so ₱80,000 is read over Alex alone
		expect(averageApi).toBe(80_000);
	});

	it("keeps the days before the tag, in the period that reaches back past it", async () => {
		await teamSold();
		await tag("2026-09-01");

		const year = await readPerformance(db, YEAR);

		expect(year.activeAgents.count).toBe(2);
		expect(year.averageApi).toBe(40_000);
	});

	it("still counts them in a month the tag falls inside, as of the day before it", async () => {
		await teamSold();
		await tag("2026-09-10");

		const { activeAgents } = await readPerformance(db, MONTH);

		expect(activeAgents.count).toBe(2);
	});

	it.each([
		["the day after the month opens", "2026-09-02", 2],
		["the last day of the period", TODAY, 2],
		["the last day of the month before", "2026-08-31", 1],
	])(
		"counts them from a tag on %s only up to the day before it",
		async (_when, day, count) => {
			await teamSold();
			await tag(day);

			const { activeAgents } = await readPerformance(db, MONTH);

			expect(activeAgents.count).toBe(count);
		},
	);

	const ratesEntered = () =>
		savePersistencyMonth(
			db,
			"2026-09",
			[
				{ agentCode: ALEX, rate: 90 },
				{ agentCode: TERESITA, rate: 70 },
			],
			UM,
		);

	it("leaves their entered rate out of the unit persistency rate from the tag day", async () => {
		await imported([]);
		await ratesEntered();
		await tag("2026-09-01");

		const { persistency } = await readPerformance(db, MONTH);

		// karina, mia and the rookie are still blank; teresita is neither counted nor not entered
		expect(persistency).toEqual({ month: "2026-09", rate: 90, notEntered: 3 });
	});

	it("still reads their rate in a month the tag falls inside", async () => {
		await imported([]);
		await ratesEntered();
		await tag("2026-09-02");

		const { persistency } = await readPerformance(db, MONTH);

		expect(persistency).toEqual({ month: "2026-09", rate: 80, notEntered: 3 });
	});

	it("has no unit rate when only inactive agents carry an entry", async () => {
		await imported([]);
		await savePersistencyMonth(
			db,
			"2026-09",
			[{ agentCode: TERESITA, rate: 70 }],
			UM,
		);
		await tag("2026-09-01");

		const { persistency } = await readPerformance(db, MONTH);

		expect(persistency).toBeNull();
	});

	const tagAgent = (agentCode: string, inactiveSince: string) =>
		db
			.update(agent)
			.set({ inactiveSince })
			.where(eq(agent.agentCode, agentCode));

	it("leaves the tenure split from the tag day, a rookie included", async () => {
		await imported([
			{ agentCode: ROOKIE, api: 13_200, ccCredit: 1 },
			{ agentCode: ALEX, api: 163_000, ccCredit: 5 },
		]);
		await tagAgent(ROOKIE, "2026-09-01");

		const { rookies, everyoneElse } = await readPerformance(db, MONTH);

		expect(rookies).toEqual({ agents: 0, api: 0 });
		expect(everyoneElse).toEqual({ agents: 4, api: 163_000 });
	});

	it("still splits them by tenure while the tag is off", async () => {
		await imported([{ agentCode: ROOKIE, api: 13_200, ccCredit: 1 }]);
		await tagAgent(ROOKIE, "2026-09-01");
		await db
			.update(agent)
			.set({ inactiveSince: null })
			.where(eq(agent.agentCode, ROOKIE));

		const { rookies } = await readPerformance(db, MONTH);

		expect(rookies).toEqual({ agents: 1, api: 13_200 });
	});

	it("leaves the production mix from the tag day, and keeps them where the period reaches back", async () => {
		await imported([
			{ agentCode: MIA, api: 9_500, ccCredit: 1 },
			{ agentCode: ALEX, api: 40_800, ccCredit: 2 },
		]);
		await tagAgent(MIA, "2026-09-01");
		const codes = (nodes: { agentCode: string; directs: unknown[] }[]) => {
			const out: string[] = [];
			const walk = (list: typeof nodes) => {
				for (const node of list) {
					out.push(node.agentCode);
					walk(node.directs as typeof nodes);
				}
			};
			walk(nodes);
			return out;
		};

		const month = await readPerformance(db, MONTH);
		const year = await readPerformance(db, YEAR);

		expect(codes(month.production.tree)).not.toContain(MIA);
		expect(month.production.total).toEqual({ api: 40_800, cases: 2 });
		expect(codes(year.production.tree)).toContain(MIA);
		expect(year.production.total).toEqual({ api: 50_300, cases: 3 });
	});

	it("draws their directs under their own upline, whose subteam keeps that production", async () => {
		await imported([
			{ agentCode: TERESITA, api: 36_500, ccCredit: 1 },
			{ agentCode: MIA, api: 9_500, ccCredit: 1 },
		]);
		// teresita over karina over mia: karina is the one tagged
		await tagAgent(KARINA, "2026-09-01");

		const { production } = await readPerformance(db, MONTH);
		const teresita = production.tree.find(
			(node) => node.agentCode === TERESITA,
		);

		expect(production.tree.map((node) => node.agentCode)).not.toContain(MIA);
		expect(teresita?.directs.map((node) => node.agentCode)).toEqual([MIA]);
		expect(teresita?.subtree).toEqual({ api: 46_000, cases: 2 });
		expect(teresita?.below).toBe(1);
	});
});

it("averages api over the active agents and case size over the period's cases", async () => {
	await imported([
		{ agentCode: ALEX, api: 40_000, ccCredit: 1 },
		{ agentCode: ALEX, api: 36_000, ccCredit: 1 },
		{ agentCode: TERESITA, api: 36_000, ccCredit: 1 },
	]);

	const { averageApi, averageCaseSize } = await readPerformance(db, MONTH);

	// ₱112,000 over the two agents past the threshold, and over the three cases it credited
	expect(averageApi).toBe(56_000);
	expect(averageCaseSize).toBe(37_333.33);
});

it("reads a divisor of zero as blank rather than as infinity", async () => {
	await imported([]);

	const { activeAgents, total, averageApi, averageCaseSize } =
		await readPerformance(db, MONTH);

	expect(activeAgents.count).toBe(0);
	expect(total).toEqual({ api: 0, cases: 0 });
	expect(averageApi).toBeNull();
	expect(averageCaseSize).toBeNull();
});

it("names the four largest plans by api and folds everything below them into one", async () => {
	await imported([
		{ napCode: "PEP", api: 61_000 },
		{ napCode: "RLP", api: 39_000 },
		{ napCode: "PXP", api: 37_000 },
		{ napCode: "PHP", api: 35_000 },
		{ napCode: "ZZZ", api: 3_000 },
		{ napCode: "YYY", api: 1_000 },
	]);

	const { byPlan } = await readPerformance(db, MONTH);

	expect(byPlan).toEqual({
		plans: [
			{ napCode: "PEP", label: "PRULINK ELITE PROTECTOR 10", api: 61_000 },
			{ napCode: "RLP", label: "PRULINK ASSURANCE ACCOUNT PLUS", api: 39_000 },
			{ napCode: "PXP", label: "PRULINK EXACT PROTECTOR 10", api: 37_000 },
			{ napCode: "PHP", label: "PRUHEALTH PRIME", api: 35_000 },
		],
		rest: 4_000,
	});
});

it("leaves the fold-up empty where four plans or fewer carry the period", async () => {
	await imported([
		{ napCode: "PEP", api: 61_000 },
		// a plan written and fully reversed inside the period is nothing to show
		{ napCode: "RLP", api: 39_000 },
		{ napCode: "RLP", api: -39_000, ccCredit: -1 },
	]);

	const { byPlan } = await readPerformance(db, MONTH);

	expect(byPlan).toEqual({
		plans: [
			{ napCode: "PEP", label: "PRULINK ELITE PROTECTOR 10", api: 61_000 },
		],
		rest: null,
	});
});

it("gives each leader their own figures and their whole subtree's", async () => {
	await imported([
		{ agentCode: ALEX, api: 40_800, ccCredit: 2 },
		{ agentCode: TERESITA, api: 36_500, ccCredit: 1 },
		{ agentCode: MIA, api: 9_500, ccCredit: 1 },
		{ agentCode: ROOKIE, api: 3_700, ccCredit: 1 },
	]);

	const { production } = await readPerformance(db, MONTH);

	// the um sits beside their own directs rather than over them, as on the team table
	expect(production.tree).toEqual([
		{
			agentCode: TERESITA,
			name: "FAJARDO, TERESITA",
			own: { api: 36_500, cases: 1 },
			subtree: { api: 46_000, cases: 2 },
			below: 2,
			terminated: false,
			directs: [
				{
					agentCode: KARINA,
					name: "VILLAMOR, KARINA",
					own: { api: 0, cases: 0 },
					subtree: { api: 9_500, cases: 1 },
					below: 1,
					terminated: false,
					directs: [
						{
							agentCode: MIA,
							name: "TAN, MIA",
							own: { api: 9_500, cases: 1 },
							subtree: { api: 9_500, cases: 1 },
							below: 0,
							terminated: false,
							directs: [],
						},
					],
				},
			],
		},
		{
			agentCode: ROOKIE,
			name: "PERALTA, KATRINA",
			own: { api: 3_700, cases: 1 },
			subtree: { api: 3_700, cases: 1 },
			below: 0,
			terminated: false,
			directs: [],
		},
		{
			agentCode: ALEX,
			name: "SANDOVAL, ALEX",
			own: { api: 40_800, cases: 2 },
			subtree: { api: 40_800, cases: 2 },
			below: 0,
			terminated: false,
			directs: [],
		},
	]);
	expect(production.total).toEqual({ api: 90_500, cases: 5 });
});

it("names a seated agent by the seat and orders the table by that name", async () => {
	await db.update(agent).set({ name: null }).where(eq(agent.agentCode, ROOKIE));
	await db.insert(user).values({
		id: "seat-rookie",
		name: "ABAD, KATRINA",
		email: "katrina@example.com",
		role: "agent",
		status: "active",
		agentCode: ROOKIE,
	});
	await imported([]);

	const { production } = await readPerformance(db, MONTH);

	expect(production.tree.map((node) => [node.agentCode, node.name])).toEqual([
		[ROOKIE, "ABAD, KATRINA"],
		[TERESITA, "FAJARDO, TERESITA"],
		[ALEX, "SANDOVAL, ALEX"],
	]);
});

it("carries an agent who left in year to date only, and marks them", async () => {
	await imported([
		{ agentCode: ROLLY, date: "2026-03-09", api: 94_800, ccCredit: 7 },
		{ agentCode: ALEX, date: "2026-09-04", api: 40_800, ccCredit: 2 },
	]);

	const month = await readPerformance(db, MONTH);
	const year = await readPerformance(db, YEAR);

	expect(month.production.tree.map((node) => node.agentCode)).not.toContain(
		ROLLY,
	);
	expect(year.production.tree).toContainEqual(
		expect.objectContaining({
			agentCode: ROLLY,
			terminated: true,
			own: { api: 94_800, cases: 7 },
		}),
	);
	expect(year.production.total).toEqual({ api: 135_600, cases: 9 });
});

it("splits the period's api by tenure as of the day being viewed", async () => {
	await imported([
		{ agentCode: ROOKIE, api: 13_200, ccCredit: 1 },
		{ agentCode: ALEX, api: 163_000, ccCredit: 5 },
	]);

	const { rookies, everyoneElse } = await readPerformance(db, MONTH);

	expect(rookies).toEqual({ agents: 1, api: 13_200 });
	expect(everyoneElse).toEqual({ agents: 4, api: 163_000 });
});

it("counts an agent appointed exactly six months back as a rookie", async () => {
	await db
		.update(agent)
		.set({ appointmentDate: "2026-03-15" })
		.where(eq(agent.agentCode, MIA));
	await imported([{ agentCode: MIA, api: 9_500, ccCredit: 1 }]);

	const { rookies } = await readPerformance(db, MONTH);

	expect(rookies).toEqual({ agents: 2, api: 9_500 });
});

it("does not read an unknown appointment date as a young one", async () => {
	await db
		.update(agent)
		.set({ appointmentDate: null })
		.where(eq(agent.agentCode, MIA));
	await imported([{ agentCode: MIA, api: 9_500, ccCredit: 1 }]);

	const { rookies, everyoneElse } = await readPerformance(db, MONTH);

	expect(rookies).toEqual({ agents: 1, api: 0 });
	expect(everyoneElse).toEqual({ agents: 4, api: 9_500 });
});

it("has no persistency reading until a month carries an entry", async () => {
	await imported([]);

	const { persistency } = await readPerformance(db, MONTH);

	expect(persistency).toBeNull();
});

it("reads persistency as the plain mean of the newest month entered", async () => {
	await imported([]);
	await savePersistencyMonth(
		db,
		"2026-07",
		[{ agentCode: ALEX, rate: 70 }],
		UM,
	);
	await savePersistencyMonth(
		db,
		"2026-08",
		[
			{ agentCode: ALEX, rate: 90 },
			{ agentCode: TERESITA, rate: 82 },
		],
		UM,
	);

	const { persistency } = await readPerformance(db, MONTH);

	// august is the newest month with anything in it, and three of its five in force are still blank
	expect(persistency).toEqual({ month: "2026-08", rate: 86, notEntered: 3 });
});

it("reads persistency no later than the month the read is for", async () => {
	await imported([]);
	await savePersistencyMonth(
		db,
		"2026-09",
		[{ agentCode: ALEX, rate: 80 }],
		UM,
	);
	await savePersistencyMonth(
		db,
		"2026-10",
		[{ agentCode: ALEX, rate: 40 }],
		UM,
	);

	const { persistency } = await readPerformance(db, MONTH);

	expect(persistency).toEqual({ month: "2026-09", rate: 80, notEntered: 4 });
});

it("breaks the chart on a month no pull covers and draws a zero on a covered one", async () => {
	const last = await pull("2025-09-16", "2025-12-31");
	await sold(last, [{ date: "2025-11-02", api: 120_000 }]);
	await imported([{ date: "2026-03-09", api: 40_000 }]);

	const { chart } = await readPerformance(db, MONTH);
	const byMonth = new Map(chart.map((month) => [month.month, month]));

	expect(chart).toHaveLength(12);
	expect(byMonth.get("2026-03")).toEqual({
		month: "2026-03",
		api: 40_000,
		lastYear: null,
		target: 600_000,
	});
	// february was pulled and sold nothing, which is a real zero
	expect(byMonth.get("2026-02")?.api).toBe(0);
	// october is past the newest pull, so the line stops rather than dropping
	expect(byMonth.get("2026-10")?.api).toBeNull();
	expect(byMonth.get("2026-11")?.lastYear).toBe(120_000);
	// last august is before the first pull's window opens
	expect(byMonth.get("2026-08")?.lastYear).toBeNull();
});

it("dates the reading at the newest pull covering the period", async () => {
	await pull("2026-01-01", "2026-08-31");
	await pull("2026-09-01", "2026-09-15");

	expect((await readPerformance(db, MONTH)).asOf).toBe("2026-09-15");
});

it("has no as-of where no pull reaches the period", async () => {
	await pull("2025-01-01", "2025-12-31");

	expect((await readPerformance(db, MONTH)).asOf).toBeNull();
});

/** a span in the middle of one month that runs into the next */
const CUSTOM = {
	scope: "custom",
	date: TODAY,
	from: "2026-03-20",
	to: "2026-04-10",
} as const;

it("sums a custom span over its own days, both ends inside", async () => {
	await imported([
		{ date: "2026-03-19", api: 1_000, ccCredit: 1 },
		{ date: "2026-03-20", api: 20_000, ccCredit: 1 },
		{ date: "2026-04-10", api: 30_000, ccCredit: 2 },
		{ date: "2026-04-11", api: 4_000, ccCredit: 1 },
	]);

	const custom = await readPerformance(db, CUSTOM);

	expect(custom.period).toEqual({ start: "2026-03-20", end: "2026-04-10" });
	expect(custom.total).toEqual({ api: 50_000, cases: 3 });
});

it("reads a custom span against no target, but still carries the monthly figures", async () => {
	await imported([]);

	const { target } = await readPerformance(db, CUSTOM);

	expect(target).toEqual({
		monthly: 600_000,
		months: 0,
		total: 0,
		perAgentMonthly: 100_000,
	});
});

it("draws the chart over the year the custom span ends in", async () => {
	const last = await pull("2025-01-01", "2025-12-31");
	await sold(last, [{ date: "2025-11-02", api: 120_000 }]);

	const { chart } = await readPerformance(db, {
		scope: "custom",
		date: TODAY,
		from: "2025-10-01",
		to: "2025-11-30",
	});

	expect(chart[0]?.month).toBe("2025-01");
	expect(chart.find((month) => month.month === "2025-11")?.api).toBe(120_000);
});

it("bounds the custom picker by the pulls that reached anyone", async () => {
	await pull("2025-03-01", "2025-06-30");
	await pull("2025-07-01", TODAY);
	// reached nobody, so it says nothing about the days in its window
	await pull("2024-01-01", "2026-12-31", false);

	expect((await readPerformance(db, MONTH)).bounds).toEqual({
		earliest: "2025-03-01",
		latest: TODAY,
	});
});

it("has no bounds before anything is imported", async () => {
	await pull("2024-01-01", "2026-12-31", false);

	expect((await readPerformance(db, MONTH)).bounds).toBeNull();
});
