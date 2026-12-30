import { describe, expect, it } from "vitest";
import { paceAgainst } from "./pace";

const september = {
	scope: "month",
	periodEnd: "2026-09-15",
	target: 600_000,
	issued: 176_000,
	asOf: "2026-09-15",
} as const;

describe("paceAgainst, month to date", () => {
	it("spreads the month's target over its days and reads it on the as-of day", () => {
		expect(paceAgainst(september)).toEqual({
			reached: (176_000 / 600_000) * 100,
			toGo: 424_000,
			onPace: { amount: 300_000, at: 50, daysLeft: 15 },
		});
	});

	it("reads on the as-of day, not the period's end", () => {
		const pace = paceAgainst({ ...september, asOf: "2026-09-10" });
		expect(pace.onPace).toEqual({
			amount: 200_000,
			at: (10 / 30) * 100,
			daysLeft: 20,
		});
	});

	it("goes no lower than nothing to go once the target is passed", () => {
		expect(paceAgainst({ ...september, issued: 650_000 }).toGo).toBe(0);
	});
});

describe("paceAgainst, year to date", () => {
	const ytd = {
		scope: "year",
		periodEnd: "2026-09-15",
		target: 5_400_000,
		issued: 1_690_000,
		asOf: "2026-09-15",
	} as const;

	it("spreads a january-to-september target over january 1 through september 30", () => {
		// 258 of 273 days
		const pace = paceAgainst(ytd);
		expect(pace.onPace?.daysLeft).toBe(15);
		expect(pace.onPace?.at).toBeCloseTo((258 / 273) * 100);
		expect(pace.onPace?.amount).toBeCloseTo((5_400_000 * 258) / 273);
		expect(pace.toGo).toBe(3_710_000);
	});
});

describe("paceAgainst, an as-of day outside the period", () => {
	it("clamps one before the period to nothing elapsed", () => {
		expect(paceAgainst({ ...september, asOf: "2026-08-31" }).onPace).toEqual({
			amount: 0,
			at: 0,
			daysLeft: 30,
		});
	});

	it("clamps one after it to the whole span", () => {
		expect(paceAgainst({ ...september, asOf: "2026-10-03" }).onPace).toEqual({
			amount: 600_000,
			at: 100,
			daysLeft: 0,
		});
	});
});

describe("paceAgainst, nothing to read against", () => {
	it("has no reading and no marker without an as-of day", () => {
		expect(paceAgainst({ ...september, asOf: null })).toEqual({
			reached: null,
			toGo: 424_000,
			onPace: null,
		});
	});

	it("has no reading and no marker against a ₱0 target", () => {
		expect(paceAgainst({ ...september, target: 0 })).toEqual({
			reached: null,
			toGo: 0,
			onPace: null,
		});
	});
});
