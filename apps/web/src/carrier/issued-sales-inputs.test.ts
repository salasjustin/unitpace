import { describe, expect, it } from "vitest";
import { recentSalesInput } from "./issued-sales-inputs";

describe("recentSalesInput", () => {
	it("takes no cursor as the first page", () => {
		expect(recentSalesInput.parse({})).toEqual({});
	});

	it("takes the cursor a page handed back", () => {
		expect(
			recentSalesInput.parse({ after: { date: "2026-09-02", row: 41 } }),
		).toEqual({ after: { date: "2026-09-02", row: 41 } });
	});

	it("turns down a cursor that is not a day and a row", () => {
		expect(
			recentSalesInput.safeParse({ after: { date: "sept", row: 41 } }).success,
		).toBe(false);
		expect(
			recentSalesInput.safeParse({ after: { date: "2026-09-02", row: 4.5 } })
				.success,
		).toBe(false);
	});
});
