import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { claimSearch } from "./-claim-search";

describe("claimSearch", () => {
	it("reads the token off the claim link", () => {
		expect(claimSearch.parse(defaultParseSearch("?token=abc123"))).toEqual({
			token: "abc123",
		});
	});

	it("takes a link without a token", () => {
		expect(claimSearch.parse({})).toEqual({});
	});
});
