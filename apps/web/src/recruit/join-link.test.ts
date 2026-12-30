import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { joinLinks, joinSearch } from "./join-link";

const TOKEN = "q7Vd3kXw9fT2mLpA0bZrYs";

const arrivedBy = (search: string) =>
	joinSearch.parse(defaultParseSearch(search)).via;

describe("joinSearch", () => {
	it("reads the agent's qr as arriving by qr", () => {
		const { qrUrl } = joinLinks("https://unit.example", TOKEN);

		expect(arrivedBy(new URL(qrUrl).search)).toBe("qr");
	});

	it("reads the plain link as arriving by link", () => {
		const { joinUrl } = joinLinks("https://unit.example", TOKEN);

		expect(arrivedBy(new URL(joinUrl).search)).toBe("link");
	});

	it("reads a hand-edited via as the plain link rather than turning the visitor away", () => {
		expect(arrivedBy("?via=poster")).toBe("link");
	});
});
