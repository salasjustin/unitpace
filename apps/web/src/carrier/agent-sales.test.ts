import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	carrierSnapshot,
	napRow,
	plan,
	salesTarget,
	snapshotAgent,
	user,
} from "@/db/schema";
import { PER_AGENT_MONTHLY_DEFAULT } from "@/settings/sales-targets.server";
import { startD1 } from "@/testing/d1";
import { readAgentSales, readAgentSalesAs } from "./agent-sales.server";
import type { PerformanceView } from "./performance.server";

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
const KARINA = "70106990";

/** the manila day the screen is read on, and the two toggle positions over it */
const TODAY = "2026-09-16";
const monthToDate = (date = TODAY): PerformanceView => ({
	scope: "month",
	date,
});
const yearToDate = (date = TODAY): PerformanceView => ({ scope: "year", date });

// nap rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(carrierSnapshot),
		db.delete(salesTarget),
		db.delete(plan),
		db.delete(user),
	]);
	await db.insert(user).values({
		id: UM,
		name: "SANDOVAL, ALEX",
		email: "um@example.com",
		role: "um",
		status: "active",
	});
});

let pulls = 0;

/** one stored nap pull over the window it covered, reaching this agent's code */
async function pull(from: string, to: string): Promise<string> {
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
	// a pull that reached nobody covers no month on the chart
	await db.insert(snapshotAgent).values({ snapshotId: id, agentCode: ALEX });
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

/** the usual world: one pull covering the year through september, and production under it */
const imported = (sales: Sale[]) =>
	pull("2026-01-01", "2026-09-15").then((id) => sold(id, sales));

/** the unit's stored targets: 100k a head from january, raised to 125k from july on */
const targetsRaisedInJuly = () =>
	db.insert(salesTarget).values([
		{
			effectiveMonth: "2026-01",
			teamMonthly: 600_000,
			perAgentMonthly: 100_000,
		},
		{
			effectiveMonth: "2026-07",
			teamMonthly: 750_000,
			perAgentMonthly: 125_000,
		},
	]);

it("carries the period's own rows and neither of the days either side of it", async () => {
	await imported([
		{ date: "2026-08-31", api: 36_500 },
		{ date: "2026-09-01", api: 1000 },
		{ date: "2026-09-30", api: 200 },
		{ date: "2026-10-01", api: 36_500 },
	]);

	expect(
		await readAgentSales(db, ALEX, monthToDate("2026-09-30")),
	).toMatchObject({
		period: { start: "2026-09-01", end: "2026-09-30" },
		api: 1200,
		cases: 2,
	});
});

it("runs year to date from january to the viewed day, leaving last december out", async () => {
	const backfill = await pull("2025-01-01", "2025-12-31");
	await sold(backfill, [{ date: "2025-12-31", api: 36_500 }]);
	await imported([
		{ date: "2026-01-14", api: 4000 },
		{ date: "2026-09-04", api: 1000 },
		{ date: "2026-09-20", api: 36_500 },
	]);

	expect(await readAgentSales(db, ALEX, yearToDate())).toMatchObject({
		period: { start: "2026-01-01", end: TODAY },
		api: 5000,
		cases: 2,
	});
});

it("leaves another agent's production out of both toggle positions", async () => {
	await imported([
		{ agentCode: KARINA, date: "2026-02-10", api: 90_000 },
		{ agentCode: KARINA, date: "2026-09-04", api: 90_000 },
		{ date: "2026-09-04", api: 1000 },
	]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		api: 1000,
		cases: 1,
	});
	expect(await readAgentSales(db, ALEX, yearToDate())).toMatchObject({
		api: 1000,
		cases: 1,
	});
});

it("reads a month the agent sold nothing in as zero, year to date still standing", async () => {
	await imported([{ date: "2026-03-09", api: 4000 }]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		api: 0,
		cases: 0,
	});
	expect(await readAgentSales(db, ALEX, yearToDate())).toMatchObject({
		api: 4000,
	});
});

it("dates the figures from the newest pull that covers the period", async () => {
	const older = await pull("2026-01-01", "2026-09-08");
	await sold(older, [{ date: "2026-09-04" }]);
	const newer = await pull("2026-01-01", "2026-09-15");
	await sold(newer, [{ date: "2026-09-11" }]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		asOf: "2026-09-15",
	});
});

it("dates the figures from the pulls it is handed, where the caller already read them", async () => {
	const handed = [{ from: "2026-01-01", to: "2026-09-12", agents: 1 }];

	expect(
		await readAgentSales(db, ALEX, monthToDate(), Promise.resolve(handed)),
	).toMatchObject({ asOf: "2026-09-12" });
});

it("has no as-of and nothing to show before anything is imported", async () => {
	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		api: 0,
		cases: 0,
		target: PER_AGENT_MONTHLY_DEFAULT,
		asOf: null,
	});
});

it("measures the month against the newest target set on or before it", async () => {
	await targetsRaisedInJuly();

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		target: 125_000,
		perAgentMonthly: 125_000,
	});
});

it("leaves a month priced at the target it was run under, whatever was set later", async () => {
	await targetsRaisedInJuly();

	expect(
		await readAgentSales(db, ALEX, monthToDate("2026-03-15")),
	).toMatchObject({ target: 100_000 });
});

it("sums year to date's target month by month at the rate each month ran under", async () => {
	await targetsRaisedInJuly();

	// january to june at 100k, july to september at 125k: the july raise re-prices nothing before it
	expect(await readAgentSales(db, ALEX, yearToDate())).toMatchObject({
		target: 975_000,
		perAgentMonthly: 125_000,
	});
});

it("falls back to the spec's default where the unit has stored no target", async () => {
	await imported([{ date: "2026-09-04" }]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		target: PER_AGENT_MONTHLY_DEFAULT,
	});
});

it("nets a reversal out of the period's cases and api, as the unit table does", async () => {
	await imported([
		{ date: "2026-09-04", api: 26_000, ccCredit: 1 },
		{ date: "2026-09-08", api: 12_200, ccCredit: 1 },
		{ date: "2026-09-12", api: -12_200, ccCredit: -1 },
	]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		api: 26_000,
		cases: 1,
	});
});

it("reads the signed-in seat's own code, over the view it is given", async () => {
	await imported([
		{ agentCode: KARINA, date: "2026-09-04", api: 90_000 },
		{ date: "2026-09-04", api: 1000 },
	]);

	expect(
		await readAgentSalesAs(db, { agentCode: ALEX }, monthToDate()),
	).toMatchObject({ api: 1000 });
});

it("has no carrier figures for a seat carrying no agent code", async () => {
	await imported([{ date: "2026-09-04" }]);

	expect(await readAgentSalesAs(db, { agentCode: null }, monthToDate())).toBe(
		null,
	);
});

it("averages the period's api over its cases", async () => {
	await imported([
		{ date: "2026-09-04", api: 50_000 },
		{ date: "2026-09-08", api: 25_000 },
	]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		averageCaseSize: 37_500,
	});
});

it("has no average case size where the period credited no case", async () => {
	await imported([{ date: "2026-08-04", api: 50_000 }]);

	expect(await readAgentSales(db, ALEX, monthToDate())).toMatchObject({
		averageCaseSize: null,
	});
});

it("splits the period by plan on this agent's own rows, never another agent's", async () => {
	await db.insert(plan).values([
		{ napCode: "RLP", fullName: "PRULife Your Term" },
		{ napCode: "PAA", fullName: "PRUMillionaire" },
	]);
	await imported([
		{ date: "2026-09-04", napCode: "RLP", api: 20_000 },
		{ date: "2026-09-05", napCode: "PAA", api: 50_000 },
		// outside the month, and someone else's: neither is this agent's month
		{ date: "2026-08-20", napCode: "RLP", api: 90_000 },
		{ agentCode: KARINA, date: "2026-09-06", napCode: "PAA", api: 400_000 },
		{ agentCode: KARINA, date: "2026-09-06", napCode: "ZZZ", api: 400_000 },
	]);

	expect((await readAgentSales(db, ALEX, monthToDate())).byPlan).toEqual({
		plans: [
			{ napCode: "PAA", label: "PRUMillionaire", api: 50_000 },
			{ napCode: "RLP", label: "PRULife Your Term", api: 20_000 },
		],
		rest: null,
	});
});

it("charts this agent alone, january to december, this year against last", async () => {
	await targetsRaisedInJuly();
	const lastYear = await pull("2025-01-01", "2025-12-31");
	await sold(lastYear, [
		{ date: "2025-02-10", api: 7000 },
		{ agentCode: KARINA, date: "2025-02-10", api: 900_000 },
	]);
	const thisYear = await pull("2026-02-01", "2026-09-15");
	await sold(thisYear, [
		{ date: "2026-03-09", api: 4000 },
		{ agentCode: KARINA, date: "2026-03-09", api: 50_000 },
	]);

	const { chart } = await readAgentSales(db, ALEX, monthToDate());

	expect(chart.map((month) => month.month)).toHaveLength(12);
	expect(chart.slice(0, 3)).toEqual([
		// no pull reaches january: a gap, not a zero
		{ month: "2026-01", api: null, lastYear: 0, target: 100_000 },
		// covered and nothing sold: a real zero
		{ month: "2026-02", api: 0, lastYear: 7000, target: 100_000 },
		{ month: "2026-03", api: 4000, lastYear: 0, target: 100_000 },
	]);
	expect(chart[6]).toMatchObject({ month: "2026-07", target: 125_000 });
	expect(chart[9]).toMatchObject({ month: "2026-10", api: null, lastYear: 0 });
});

/** a custom span that crosses the new year */
const acrossNewYear: PerformanceView = {
	scope: "custom",
	date: TODAY,
	from: "2025-12-20",
	to: "2026-01-10",
};

it("carries a custom span's own days across a year boundary, and none either side", async () => {
	const id = await pull("2025-12-01", "2026-01-31");
	await sold(id, [
		{ date: "2025-12-19", api: 1_000 },
		{ date: "2025-12-20", api: 20_000 },
		{ date: "2026-01-10", api: 30_000 },
		{ date: "2026-01-11", api: 4_000 },
	]);

	expect(await readAgentSales(db, ALEX, acrossNewYear)).toMatchObject({
		period: { start: "2025-12-20", end: "2026-01-10" },
		api: 50_000,
		cases: 2,
	});
});

it("reads a custom span against no target, still carrying the monthly figure in force today", async () => {
	await targetsRaisedInJuly();

	expect(await readAgentSales(db, ALEX, acrossNewYear)).toMatchObject({
		target: 0,
		perAgentMonthly: 125_000,
	});
});

it("charts the year a custom span ends in", async () => {
	const id = await pull("2025-01-01", "2025-12-31");
	await sold(id, [{ date: "2025-06-10", api: 36_500 }]);

	const { chart } = await readAgentSales(db, ALEX, {
		scope: "custom",
		date: TODAY,
		from: "2025-05-01",
		to: "2025-07-31",
	});

	expect(chart[0]?.month).toBe("2025-01");
	expect(chart.find((month) => month.month === "2025-06")?.api).toBe(36_500);
});
