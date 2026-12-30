import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { clientsSearch, productionSearch } from "./-search";

describe("productionSearch", () => {
	it("opens on the month to date", () => {
		expect(productionSearch.parse(defaultParseSearch("?"))).toEqual({
			scope: "month",
		});
	});

	it("takes the month to date named in the url", () => {
		expect(
			productionSearch.parse(defaultParseSearch("?scope=month")).scope,
		).toBe("month");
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

	it("takes the custom span named in the url, the right way round", () => {
		expect(
			productionSearch.parse(
				defaultParseSearch("?scope=custom&from=2026-03-31&to=2026-03-01"),
			),
		).toEqual({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });
	});

	it("opens on the month to date when custom is short a day", () => {
		expect(
			productionSearch.parse(defaultParseSearch("?scope=custom&to=2026-03-01")),
		).toEqual({ scope: "month" });
	});
});

describe("clientsSearch", () => {
	const CHALLENGE = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

	it("opens on the whole list", () => {
		expect(clientsSearch.parse(defaultParseSearch("?"))).toEqual({});
	});

	it("takes the challenge the url names", () => {
		expect(
			clientsSearch.parse(defaultParseSearch(`?challenge=${CHALLENGE}`)),
		).toEqual({ challenge: CHALLENGE });
	});

	it("opens on the whole list when the url names something that is no challenge id", () => {
		expect(
			clientsSearch.parse(defaultParseSearch("?challenge=doctors")).challenge,
		).toBeUndefined();
		expect(
			clientsSearch.parse(defaultParseSearch("?challenge=2026")).challenge,
		).toBeUndefined();
	});
});
