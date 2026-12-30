import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, carrierSnapshot, napRow, plan, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readRecentSales } from "./issued-sales.server";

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
/** a code the carrier credits that no agent row carries — the import has not been told about it yet */
const RENATO = "70180024";

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(carrierSnapshot),
		db.delete(plan),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(user).values({
		id: UM,
		name: "SANDOVAL, ALEX",
		email: "um@example.com",
		role: "um",
		status: "active",
	});
	await db.insert(agent).values([
		{ agentCode: ALEX, name: "SANDOVAL, ALEX" },
		{ agentCode: KARINA, name: "VILLAMOR, KARINA" },
	]);
	// RLP carries the um's own shorthand, PRUHEALTH PRIME none, and ZZZ has no plan row at all
	await db.insert(plan).values([
		{
			napCode: "RLP",
			fullName: "PRULINK ASSURANCE ACCOUNT PLUS",
			shortName: "PAA+",
		},
		{ napCode: "PHP", fullName: "PRUHEALTH PRIME", shortName: null },
	]);
});

let pulls = 0;

/** one stored nap pull over the window it covered */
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
	return id;
}

interface Sale {
	agentCode?: string;
	agentName?: string;
	napCode?: string;
	date?: string;
	api?: number;
	ccCredit?: number;
}

let policies = 0;

async function sold(snapshotId: string, sales: Sale[]) {
	// one statement a row: d1 binds at most 100 parameters, and a row takes nine
	for (const sale of sales) {
		await db.insert(napRow).values({
			policyNumber: String(10000001 + policies++),
			transactionDate: sale.date ?? "2026-09-04",
			accountType: "IS",
			contractTypeCode: sale.napCode ?? "RLP",
			agentCode: sale.agentCode ?? ALEX,
			agentName: sale.agentName ?? "SANDOVAL, ALEX",
			api: sale.api ?? 60_000,
			ccCredit: sale.ccCredit ?? 1,
			snapshotId,
		});
	}
}

const PAGE = { limit: 10 };

const newestFirst = async () =>
	(await readRecentSales(db, PAGE)).rows.map((row) => row.date);

it("lists the newest sale first", async () => {
	await sold(await pull("2026-01-01", "2026-09-15"), [
		{ date: "2026-08-30" },
		{ date: "2026-09-12" },
		{ date: "2026-09-02" },
	]);

	expect(await newestFirst()).toEqual([
		"2026-09-12",
		"2026-09-02",
		"2026-08-30",
	]);
});

it("carries the date, the agent, the plan, the cases and the api, never the policy number", async () => {
	await sold(await pull("2026-01-01", "2026-09-15"), [
		{ date: "2026-09-04", napCode: "RLP", api: 26_000.456, ccCredit: 1 },
	]);

	const { rows } = await readRecentSales(db, PAGE);

	expect(rows).toEqual([
		{
			date: "2026-09-04",
			agentName: "SANDOVAL, ALEX",
			planLabel: "PAA+",
			cases: 1,
			api: 26_000.46,
		},
	]);
});

it("labels a plan with no short name by its full name, and an unknown code by the code", async () => {
	await sold(await pull("2026-01-01", "2026-09-15"), [
		{ date: "2026-09-04", napCode: "PHP" },
		{ date: "2026-09-03", napCode: "ZZZ" },
	]);

	const { rows } = await readRecentSales(db, PAGE);

	expect(rows.map((row) => row.planLabel)).toEqual(["PRUHEALTH PRIME", "ZZZ"]);
});

it("names a seated agent by the seat, a rostered one by the roster, and an unknown code by the row", async () => {
	await db.insert(user).values({
		id: "seat-karina",
		name: "Karina Villamor",
		email: "karina@example.com",
		role: "agent",
		status: "active",
		agentCode: KARINA,
	});
	await sold(await pull("2026-01-01", "2026-09-15"), [
		{ date: "2026-09-04", agentCode: KARINA, agentName: "VILLAMOR, K" },
		{ date: "2026-09-03", agentCode: ALEX, agentName: "SANDOVAL, A" },
		{ date: "2026-09-02", agentCode: RENATO, agentName: "CRUZ, RENATO" },
	]);

	const { rows } = await readRecentSales(db, PAGE);

	expect(rows.map((row) => row.agentName)).toEqual([
		"Karina Villamor",
		"SANDOVAL, ALEX",
		"CRUZ, RENATO",
	]);
});

it("keeps a reversal as its own row with its own sign", async () => {
	await sold(await pull("2026-01-01", "2026-09-15"), [
		{ date: "2026-09-10", api: -26_000, ccCredit: -1 },
		{ date: "2026-09-04", api: 26_000, ccCredit: 1 },
	]);

	const { rows } = await readRecentSales(db, PAGE);

	expect(rows.map(({ cases, api }) => ({ cases, api }))).toEqual([
		{ cases: -1, api: -26_000 },
		{ cases: 1, api: 26_000 },
	]);
});

describe("paging", () => {
	// twelve sales over three days, four a day, each told apart by its api
	const twelveOverThreeDays = async () =>
		sold(
			await pull("2026-01-01", "2026-09-15"),
			Array.from({ length: 12 }, (_, i) => ({
				date: `2026-09-0${1 + (i % 3)}`,
				api: 1_000 + i,
			})),
		);

	it("stops a page at the limit and hands back where to carry on", async () => {
		await twelveOverThreeDays();

		const first = await readRecentSales(db, PAGE);

		expect(first.rows).toHaveLength(10);
		expect(first.next).not.toBeNull();
	});

	it("carries on from the cursor without a gap or a repeat, dates tied or not", async () => {
		await twelveOverThreeDays();

		const first = await readRecentSales(db, PAGE);
		const second = await readRecentSales(db, {
			...PAGE,
			after: first.next ?? undefined,
		});

		const apis = [...first.rows, ...second.rows].map((row) => row.api);
		expect([...apis].sort((a, b) => a - b)).toEqual(
			Array.from({ length: 12 }, (_, i) => 1_000 + i),
		);
		expect([...first.rows, ...second.rows].map((row) => row.date)).toEqual([
			...Array(4).fill("2026-09-03"),
			...Array(4).fill("2026-09-02"),
			...Array(4).fill("2026-09-01"),
		]);
	});

	it("has nowhere to carry on from the last page", async () => {
		await twelveOverThreeDays();

		const first = await readRecentSales(db, PAGE);
		const last = await readRecentSales(db, {
			...PAGE,
			after: first.next ?? undefined,
		});

		expect(last.rows).toHaveLength(2);
		expect(last.next).toBeNull();
	});

	it("has no next page when the sales fill the page exactly", async () => {
		await sold(
			await pull("2026-01-01", "2026-09-15"),
			Array.from({ length: 10 }, () => ({ date: "2026-09-01" })),
		);

		expect((await readRecentSales(db, PAGE)).next).toBeNull();
	});
});
