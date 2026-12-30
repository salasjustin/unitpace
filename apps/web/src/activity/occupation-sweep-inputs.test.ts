import { describe, expect, it } from "vitest";
import {
	addTypedOccupationInput,
	foldTypedOccupationInput,
} from "./occupation-sweep-inputs";

describe("addTypedOccupationInput", () => {
	it("keeps the capitals the agent typed and trims the row's whitespace", () => {
		expect(addTypedOccupationInput.parse({ value: " Pharmacist " })).toEqual({
			value: "Pharmacist",
		});
	});

	it("refuses a value that is only whitespace", () => {
		expect(addTypedOccupationInput.safeParse({ value: "   " }).success).toBe(
			false,
		);
	});

	it("refuses a value longer than the box the agent typed it into", () => {
		expect(
			addTypedOccupationInput.safeParse({ value: "a".repeat(61) }).success,
		).toBe(false);
	});
});

describe("foldTypedOccupationInput", () => {
	it("takes the occupation id the picker hands back", () => {
		expect(
			foldTypedOccupationInput.parse({ value: "Seaman", intoId: "seafarer" }),
		).toEqual({ value: "Seaman", intoId: "seafarer" });
	});

	it("refuses an id that is typed prose rather than one of the list's own", () => {
		expect(
			foldTypedOccupationInput.safeParse({
				value: "Seaman",
				intoId: "the seafarer one",
			}).success,
		).toBe(false);
	});
});
