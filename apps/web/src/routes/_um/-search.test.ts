import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import {
	plansSearch,
	productionSearch,
	recruitmentSearch,
	teamSearch,
	unitProductionSearch,
} from "./-search";

describe("teamSearch", () => {
	it("keeps an all-digit carrier code a string", () => {
		expect(teamSearch.parse(defaultParseSearch("?seat=7200001"))).toEqual({
			seat: "7200001",
		});
	});

	it("leaves the code out when the um opened Team herself", () => {
		expect(teamSearch.parse(defaultParseSearch("?"))).toEqual({});
	});

	it("keeps the sorted column and its direction through a reload", () => {
		expect(
			teamSearch.parse(defaultParseSearch("?sort=manpower&dir=desc")),
		).toEqual({ sort: "manpower", dir: "desc" });
		expect(teamSearch.parse(defaultParseSearch("?sort=joined"))).toEqual({
			sort: "joined",
		});
	});

	it("reads a column or direction the table does not sort on as the default order", () => {
		expect(
			teamSearch.parse(defaultParseSearch("?sort=name&dir=sideways")),
		).toEqual({});
	});
});

describe("plansSearch", () => {
	it("carries a product as its code and its full name", () => {
		expect(
			plansSearch.parse(defaultParseSearch("?plan=FLEXI&planName=Flexi+Life")),
		).toEqual({ plan: "FLEXI", planName: "Flexi Life" });
	});

	it("keeps an all-digit contract type a string", () => {
		expect(plansSearch.parse(defaultParseSearch("?plan=0620")).plan).toBe(
			"0620",
		);
	});

	it("leaves both out when the um opened Plans herself", () => {
		expect(plansSearch.parse(defaultParseSearch("?"))).toEqual({});
	});
});

describe("productionSearch", () => {
	it("opens on the month to date", () => {
		expect(productionSearch.parse(defaultParseSearch("?"))).toEqual({
			scope: "month",
		});
	});

	it("takes the year to date named in the url", () => {
		expect(
			productionSearch.parse(defaultParseSearch("?scope=year")).scope,
		).toBe("year");
	});

	it("falls back to the month to date when the url names a quarter", () => {
		expect(
			productionSearch.parse(defaultParseSearch("?scope=quarter")).scope,
		).toBe("month");
	});

	it("falls back to the month to date when the url names a number", () => {
		expect(productionSearch.parse(defaultParseSearch("?scope=1")).scope).toBe(
			"month",
		);
	});

	it("takes the custom span named in the url", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-03-01&to=2026-03-31"),
			),
		).toEqual({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });
	});

	it("reads a span named back to front the right way round", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-03-31&to=2026-03-01"),
			),
		).toEqual({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });
	});

	it("opens on the month to date when custom is short a day", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-03-01"),
			),
		).toEqual({ scope: "month" });
	});

	it("opens on the month to date when custom names a day the calendar doesn't have", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-02-01&to=2026-02-30"),
			),
		).toEqual({ scope: "month" });
	});

	it("opens on the month to date when a day arrives parsed to a number", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=20260301&to=2026-03-31"),
			),
		).toEqual({ scope: "month" });
	});

	it("drops a stray day from the year to date", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=year&from=2026-03-01&to=2026-03-31"),
			),
		).toEqual({ scope: "year" });
	});
});

describe("unitProductionSearch", () => {
	it("narrows to the agent the url names, an all-digit code kept a string", () => {
		expect(
			unitProductionSearch.parse(
				defaultParseSearch("?scope=year&agent=70106992"),
			),
		).toEqual({ scope: "year", agent: "70106992" });
	});

	it("leaves the agent out when the url names none", () => {
		expect(unitProductionSearch.parse(defaultParseSearch("?"))).toEqual({
			scope: "month",
		});
	});

	it("drops an empty agent rather than refusing the url", () => {
		expect(unitProductionSearch.parse(defaultParseSearch("?agent="))).toEqual({
			scope: "month",
		});
	});

	it("reads the period as productionSearch does", () => {
		expect(
			unitProductionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-03-31&to=2026-03-01"),
			),
		).toEqual({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });
	});
});

describe("recruitmentSearch", () => {
	it("reads the current month where the url names none", () => {
		expect(recruitmentSearch.parse(defaultParseSearch("?"))).toEqual({});
	});

	it("takes the recruitment funnel's month off the url, and no period", () => {
		expect(
			recruitmentSearch.parse(
				defaultParseSearch("?scope=year&recruitMonth=2026-04"),
			),
		).toEqual({ recruitMonth: "2026-04" });
	});

	it("leaves the month out where the url names something no month is", () => {
		for (const typed of ["2026-13", "april", "2026", "2026-04-01"]) {
			expect(
				recruitmentSearch.parse(defaultParseSearch(`?recruitMonth=${typed}`)),
			).toEqual({});
		}
	});
});
