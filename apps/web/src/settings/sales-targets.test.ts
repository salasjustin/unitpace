import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { salesTarget } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readSalesTargets, saveSalesTargets } from "./sales-targets.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

beforeEach(async () => {
	await db.delete(salesTarget);
});

it("reads the spec's defaults where the um has stored nothing", async () => {
	expect(await readSalesTargets(db, "2026-09")).toEqual({
		teamMonthly: 600_000,
		perAgentMonthly: 100_000,
	});
});

it("applies a save from its own month on, leaving the month before it alone", async () => {
	await saveSalesTargets(
		db,
		{ teamMonthly: 750_000, perAgentMonthly: 120_000 },
		"2026-09",
	);

	expect(await readSalesTargets(db, "2026-09")).toEqual({
		teamMonthly: 750_000,
		perAgentMonthly: 120_000,
	});
	expect(await readSalesTargets(db, "2026-08")).toEqual({
		teamMonthly: 600_000,
		perAgentMonthly: 100_000,
	});
});

it("replaces a second save in the same month rather than failing on the key", async () => {
	await saveSalesTargets(
		db,
		{ teamMonthly: 750_000, perAgentMonthly: 120_000 },
		"2026-09",
	);
	await saveSalesTargets(
		db,
		{ teamMonthly: 800_000, perAgentMonthly: 125_000 },
		"2026-09",
	);

	expect(await readSalesTargets(db, "2026-09")).toEqual({
		teamMonthly: 800_000,
		perAgentMonthly: 125_000,
	});
});

it("carries a month forward until a newer row takes over", async () => {
	await saveSalesTargets(
		db,
		{ teamMonthly: 700_000, perAgentMonthly: 110_000 },
		"2026-03",
	);
	await saveSalesTargets(
		db,
		{ teamMonthly: 900_000, perAgentMonthly: 150_000 },
		"2026-09",
	);

	expect(await readSalesTargets(db, "2026-08")).toEqual({
		teamMonthly: 700_000,
		perAgentMonthly: 110_000,
	});
	expect(await readSalesTargets(db, "2026-11")).toEqual({
		teamMonthly: 900_000,
		perAgentMonthly: 150_000,
	});
});
