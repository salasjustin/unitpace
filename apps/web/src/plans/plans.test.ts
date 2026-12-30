import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { plan } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	addPlan,
	DuplicatePlanError,
	readPlans,
	restorePlan,
	retirePlan,
	savePlan,
	UnknownPlanError,
} from "./plans.server";
import { addPlanInput, savePlanInput } from "./plans-inputs";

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
	await db.delete(plan);
});

it("reads the whole catalogue, active before retired and each a to z", async () => {
	await db.insert(plan).values([
		{ napCode: "B", fullName: "Blue", retiredAt: "2026-04-01" },
		{ napCode: "C", fullName: "Amber" },
		{ napCode: "A", fullName: "Zinnia" },
		{ napCode: "D", fullName: "Auburn", retiredAt: "2026-03-01" },
	]);

	expect((await readPlans(db)).map((row) => row.napCode)).toEqual([
		"C",
		"A",
		"D",
		"B",
	]);
});

it("reads a plan the import added with no short name, type or currency", async () => {
	await db.insert(plan).values({ napCode: "PL01", fullName: "PRULink Assure" });

	expect(await readPlans(db)).toEqual([
		{
			napCode: "PL01",
			fullName: "PRULink Assure",
			shortName: null,
			type: null,
			currency: null,
			retiredAt: null,
		},
	]);
});

it("adds a plan with all five fields the um typed", async () => {
	await addPlan(db, {
		napCode: "PL02",
		fullName: "PRUHealth Prime",
		shortName: "Prime",
		type: "health",
		currency: "USD",
	});

	expect(await readPlans(db)).toEqual([
		{
			napCode: "PL02",
			fullName: "PRUHealth Prime",
			shortName: "Prime",
			type: "health",
			currency: "USD",
			retiredAt: null,
		},
	]);
});

it("refuses a code the catalogue already holds and leaves the stored row alone", async () => {
	await addPlan(db, {
		napCode: "PL03",
		fullName: "PRUTerm 20",
		shortName: "Term 20",
		type: "term",
		currency: "PHP",
	});

	await expect(
		addPlan(db, {
			napCode: "PL03",
			fullName: "Something else",
			shortName: null,
			type: null,
			currency: null,
		}),
	).rejects.toThrow(DuplicatePlanError);

	expect(await readPlans(db)).toEqual([
		{
			napCode: "PL03",
			fullName: "PRUTerm 20",
			shortName: "Term 20",
			type: "term",
			currency: "PHP",
			retiredAt: null,
		},
	]);
});

it("saves the four fields the um edited, never the code", async () => {
	await db.insert(plan).values({ napCode: "PL04", fullName: "PRULink Assure" });

	await savePlan(db, "PL04", {
		fullName: "PRULink Assure Account",
		shortName: "Assure",
		type: "investment_linked",
		currency: "PHP",
	});

	expect(await readPlans(db)).toEqual([
		{
			napCode: "PL04",
			fullName: "PRULink Assure Account",
			shortName: "Assure",
			type: "investment_linked",
			currency: "PHP",
			retiredAt: null,
		},
	]);
});

it("stores null for a short name, type or currency the um cleared", async () => {
	await addPlan(db, {
		napCode: "PL05",
		fullName: "PRUShield",
		shortName: "Shield",
		type: "health",
		currency: "USD",
	});

	// the cleared boxes reach savePlan the way the screen submits them: through the input schema
	await savePlan(
		db,
		"PL05",
		savePlanInput.parse({
			fullName: "PRUShield",
			shortName: "",
			type: "",
			currency: "",
		}),
	);

	expect(await readPlans(db)).toEqual([
		{
			napCode: "PL05",
			fullName: "PRUShield",
			shortName: null,
			type: null,
			currency: null,
			retiredAt: null,
		},
	]);
});

it("refuses to save a code the catalogue does not hold", async () => {
	await expect(
		savePlan(db, "NOPE", {
			fullName: "Ghost",
			shortName: null,
			type: null,
			currency: null,
		}),
	).rejects.toThrow(UnknownPlanError);
});

it("retires a plan on the date it is given, and keeps it readable", async () => {
	await db.insert(plan).values([
		{ napCode: "PL06", fullName: "PRUTerm 10" },
		{ napCode: "PL07", fullName: "PRUAccident" },
	]);

	await retirePlan(db, "PL06", "2026-09-19");

	// retired goes last, and still carries every field the screen shows
	expect(await readPlans(db)).toEqual([
		expect.objectContaining({ napCode: "PL07", retiredAt: null }),
		expect.objectContaining({ napCode: "PL06", retiredAt: "2026-09-19" }),
	]);
});

it("restores a retired plan", async () => {
	await db.insert(plan).values({ napCode: "PL08", fullName: "PRUAccident" });
	await retirePlan(db, "PL08", "2026-09-19");

	await restorePlan(db, "PL08");

	expect(await readPlans(db)).toEqual([
		expect.objectContaining({ napCode: "PL08", retiredAt: null }),
	]);
});

it("refuses to retire or restore a code the catalogue does not hold", async () => {
	await expect(retirePlan(db, "NOPE", "2026-09-19")).rejects.toThrow(
		UnknownPlanError,
	);
	await expect(restorePlan(db, "NOPE")).rejects.toThrow(UnknownPlanError);
});

it("refuses a type or currency outside the closed sets", async () => {
	const values = {
		napCode: "PL09",
		fullName: "PRULink Elite",
		shortName: "Elite",
		type: "investment_linked",
		currency: "PHP",
	};

	expect(addPlanInput.safeParse(values).success).toBe(true);
	expect(addPlanInput.safeParse({ ...values, type: "endowment" }).success).toBe(
		false,
	);
	expect(addPlanInput.safeParse({ ...values, currency: "EUR" }).success).toBe(
		false,
	);
	expect(savePlanInput.safeParse({ ...values, fullName: "" }).success).toBe(
		false,
	);
});
