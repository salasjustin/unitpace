import { describe, expect, it } from "vitest";
import { performanceInput } from "./performance-inputs";

describe("performanceInput", () => {
	it("takes a custom span as its two days", () => {
		expect(
			performanceInput.parse({
				scope: "custom",
				from: "2026-03-01",
				to: "2026-03-31",
			}),
		).toEqual({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });
	});

	it("turns down a span that ends before it starts", () => {
		expect(
			performanceInput.safeParse({
				scope: "custom",
				from: "2026-03-31",
				to: "2026-03-01",
			}).success,
		).toBe(false);
	});

	it("takes a one-day span", () => {
		expect(
			performanceInput.safeParse({
				scope: "custom",
				from: "2026-03-01",
				to: "2026-03-01",
			}).success,
		).toBe(true);
	});

	it("turns down a day the calendar doesn't have", () => {
		expect(
			performanceInput.safeParse({
				scope: "custom",
				from: "2026-02-01",
				to: "2026-02-30",
			}).success,
		).toBe(false);
	});

	it("turns down a custom scope missing a day", () => {
		expect(
			performanceInput.safeParse({ scope: "custom", from: "2026-02-01" })
				.success,
		).toBe(false);
	});

	it("drops any days sent with the month or year to date", () => {
		expect(
			performanceInput.parse({
				scope: "year",
				from: "2026-03-01",
				to: "2026-03-31",
			}),
		).toEqual({ scope: "year" });
	});

	it("turns down a scope it doesn't know", () => {
		expect(performanceInput.safeParse({ scope: "quarter" }).success).toBe(
			false,
		);
	});
});
