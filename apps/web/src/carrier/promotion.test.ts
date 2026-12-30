import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	persistencyEntry,
	snapshotAgent,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	readPromotion,
	readPromotionAs,
	readPromotionFor,
} from "./promotion.server";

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
const BEA = "70106990";
const CARL = "70106991";
const DINA = "70106992";

/** the day every reading below is taken on; the window is october 2025 through it */
const TODAY = "2026-09-20";

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(snapshotAgent),
		db.delete(carrierSnapshot),
		db.delete(persistencyEntry),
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
});

/** one agent row per code, parent-first: reports_to points at another agent row */
const team = (
	rows: { code: string; reportsTo?: string; terminationDate?: string }[],
) =>
	db.insert(agent).values(
		rows.map((row) => ({
			agentCode: row.code,
			name: row.code,
			reportsTo: row.reportsTo ?? null,
			appointmentDate: "2019-02-01",
			terminationDate: row.terminationDate ?? null,
		})),
	);

let seats = 0;

/** a claimed seat over a code `team` already wrote: what puts that code on the unit's table */
const seat = (agentCode: string) =>
	db.insert(user).values({
		id: `seat-${++seats}`,
		name: agentCode,
		email: `${agentCode}@example.test`,
		role: "agent",
		status: "active",
		agentCode,
	});

/** the admin's own typing on the update screen: pru's rate for one agent for one month */
const entered = (rows: { agentCode: string; month: string; rate: number }[]) =>
	db
		.insert(persistencyEntry)
		.values(rows.map((row) => ({ ...row, enteredBy: UM })));

let pulls = 0;

/** one stored nap pull over the window it covered; `reached` is whether it named any agent */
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
	date?: string;
	api?: number;
}

let policies = 0;

async function sold(snapshotId: string, sales: Sale[]) {
	if (sales.length === 0) return;
	await db.insert(napRow).values(
		sales.map((sale) => ({
			policyNumber: String(10000001 + policies++),
			transactionDate: sale.date ?? "2026-03-02",
			accountType: "IS",
			contractTypeCode: "RLP",
			agentCode: sale.agentCode ?? ALEX,
			agentName: "SANDOVAL, ALEX",
			api: sale.api ?? 60_000,
			ccCredit: 1,
			snapshotId,
		})),
	);
}

/** the usual world: pulls covering the whole window, and the production under them */
const imported = (sales: Sale[]) =>
	pull("2025-01-01", "2025-12-31")
		.then((id) => sold(id, sales.filter(lastYear)))
		.then(() => pull("2026-01-01", TODAY))
		.then((id) =>
			sold(
				id,
				sales.filter((sale) => !lastYear(sale)),
			),
		);

const lastYear = (sale: Sale) => (sale.date ?? "2026-03-02") < "2026-01-01";

it("sums the agent's own production and every level beneath it into the subteam figure", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	await imported([
		{ agentCode: ALEX, api: 100_000 },
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.subteamProduction).toEqual({
		value: 700_000,
		gate: 2_000_000,
		met: false,
	});
});

it("counts only the agent's own code in the personal figure, downline and all", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	await imported([
		{ agentCode: ALEX, api: 100_000 },
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.personalProduction).toEqual({
		value: 100_000,
		gate: 750_000,
		met: false,
	});
});

it("reads an agent with nobody beneath them at their own production, on both figures", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await imported([
		{ agentCode: ALEX, api: 100_000 },
		{ agentCode: BEA, api: 900_000 },
	]);

	const promotion = await readPromotion(db, BEA, TODAY);

	expect(promotion.subteamProduction.value).toBe(900_000);
	expect(promotion.personalProduction.value).toBe(900_000);
});

it("leaves an agent outside the subtree out of both figures", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }, { code: DINA }]);
	await imported([
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: DINA, api: 800_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.subteamProduction.value).toBe(200_000);
	expect(promotion.personalProduction.value).toBe(0);
});

it("leaves a sale outside the twelve months out of both figures", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await imported([
		{ agentCode: ALEX, date: "2025-09-30", api: 500_000 },
		{ agentCode: BEA, date: "2025-09-30", api: 500_000 },
		{ agentCode: ALEX, date: "2025-10-01", api: 100_000 },
		{ agentCode: BEA, date: "2026-09-20", api: 200_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.window).toEqual({ start: "2025-10-01", end: TODAY });
	expect(promotion.subteamProduction.value).toBe(300_000);
	expect(promotion.personalProduction.value).toBe(100_000);
});

it("averages the active agents over twelve months, not over the months that carried sales", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	// one sale, in april: it makes bea active as at april and holds for the six months after
	await imported([{ agentCode: BEA, date: "2026-04-10", api: 36_000 }]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.activeAgents).toEqual({ value: 0.5, gate: 3, met: false });
});

it("ages a sale out of the active count twelve months after it, inside the window", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	const backfill = await pull("2024-01-01", "2024-12-31");
	// december's sale still makes bea active as at october and november, and nothing after
	await sold(backfill, [{ agentCode: BEA, date: "2024-12-05", api: 36_000 }]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.activeAgents.value).toBe(0.17);
});

it("holds the average under the count the whole window would give when a member crosses partway", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: ALEX },
	]);
	await imported([
		// alex clears the threshold at every month of the window; bea only from july on
		{ agentCode: ALEX, date: "2025-10-05", api: 36_000 },
		{ agentCode: BEA, date: "2026-07-01", api: 36_000 },
		{ agentCode: CARL, date: "2026-07-01", api: 35_999 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.activeAgents.value).toBe(1.25);
});

it("reads the newest persistency entry on or before the window's end, and no other", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await entered([
		{ agentCode: ALEX, month: "2026-06", rate: 75 },
		{ agentCode: ALEX, month: "2026-08", rate: 82 },
		{ agentCode: ALEX, month: "2026-10", rate: 95 },
		{ agentCode: BEA, month: "2026-09", rate: 40 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.persistency).toEqual({
		rate: 82,
		month: "2026-08",
		gate: 80,
		met: true,
	});
});

it("reads an agent pru has said nothing about as not entered, and leaves that gate unmet", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await entered([{ agentCode: BEA, month: "2026-08", rate: 95 }]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.persistency).toEqual({
		rate: null,
		month: null,
		gate: 80,
		met: false,
	});
});

it("counts exactly the gates met, a not-entered persistency among the unmet", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await imported([
		{ agentCode: ALEX, date: "2025-11-10", api: 1_000_000 },
		{ agentCode: BEA, date: "2026-02-10", api: 1_200_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect([
		promotion.subteamProduction.met,
		promotion.personalProduction.met,
		promotion.activeAgents.met,
		promotion.persistency.met,
	]).toEqual([true, true, false, false]);
	expect(promotion.met).toBe(2);
});

it("names the earliest month the pulls really cover, a pull that reached nobody aside", async () => {
	await team([{ code: ALEX }]);
	await pull("2025-01-01", "2025-12-31", false);
	const thisYear = await pull("2026-01-01", TODAY);
	await sold(thisYear, [{ agentCode: ALEX, api: 100_000 }]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.coveredFrom).toBe("2026-01");
});

it("reads the whole window as covered where a pull reaches back past its start", async () => {
	await team([{ code: ALEX }]);
	await imported([{ agentCode: ALEX, api: 100_000 }]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.coveredFrom).toBe("2025-01");
});

it("reads the seat's own gates off the code it carries, and nobody else's", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await imported([
		{ agentCode: ALEX, api: 100_000 },
		{ agentCode: BEA, api: 200_000 },
	]);

	const promotion = await readPromotionAs(db, { agentCode: BEA }, TODAY);

	expect(promotion?.agentCode).toBe(BEA);
	expect(promotion?.subteamProduction.value).toBe(200_000);
});

it("reads a seat carrying no agent code as no promotion at all", async () => {
	await team([{ code: ALEX }]);
	await imported([{ agentCode: ALEX, api: 100_000 }]);

	expect(await readPromotionAs(db, { agentCode: null }, TODAY)).toBeNull();
});

it("walks out of a cycle in the stored tree rather than hanging on it", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	// the write path refuses this (db/tree.ts); a tree set by hand is still read back as it stands
	await db
		.update(agent)
		.set({ reportsTo: CARL })
		.where(eq(agent.agentCode, ALEX));
	await imported([
		{ agentCode: ALEX, api: 100_000 },
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);

	const promotion = await readPromotion(db, ALEX, TODAY);

	expect(promotion.subteamProduction.value).toBe(700_000);
});

it("hands the um the gates the agent themselves reads, for a seat on the unit's table", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	await seat(BEA);
	await imported([
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);

	expect(await readPromotionFor(db, BEA, TODAY)).toEqual(
		await readPromotionAs(db, { agentCode: BEA }, TODAY),
	);
});

it("reads a roster code nobody has claimed as no promotion, production and all", async () => {
	await team([{ code: ALEX }, { code: DINA, reportsTo: ALEX }]);
	await imported([{ agentCode: DINA, api: 900_000 }]);

	expect(await readPromotionFor(db, DINA, TODAY)).toBeNull();
});

it("carries a seated agent's roster-only downline into their subteam figure", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	await seat(BEA);
	await imported([
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);

	expect(
		(await readPromotionFor(db, BEA, TODAY))?.subteamProduction.value,
	).toBe(600_000);
});

it("reads a delisted seat as no promotion", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX, terminationDate: "2026-09-19" },
	]);
	await seat(BEA);
	await imported([{ agentCode: BEA, api: 200_000 }]);

	expect(await readPromotionFor(db, BEA, TODAY)).toBeNull();
});

it("still hands the um an inactive seat's gates, as their detail page still reads", async () => {
	await team([
		{ code: ALEX },
		{ code: BEA, reportsTo: ALEX },
		{ code: CARL, reportsTo: BEA },
	]);
	await seat(BEA);
	await imported([
		{ agentCode: BEA, api: 200_000 },
		{ agentCode: CARL, api: 400_000 },
	]);
	await db
		.update(agent)
		.set({ inactiveSince: TODAY })
		.where(eq(agent.agentCode, BEA));

	const promotion = await readPromotionFor(db, BEA, TODAY);

	expect(promotion).toEqual(await readPromotion(db, BEA, TODAY));
	expect(promotion?.subteamProduction.value).toBe(600_000);
});

it("reads a code the unit's table has no line for at all as no promotion", async () => {
	await team([{ code: ALEX }, { code: BEA, reportsTo: ALEX }]);
	await seat(BEA);

	expect(await readPromotionFor(db, "70199999", TODAY)).toBeNull();
});
