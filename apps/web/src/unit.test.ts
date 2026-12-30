import { describe, expect, it } from "vitest";
import { unit, unitNameFrom } from "./unit";

describe("unitNameFrom", () => {
	it("defaults to unitpace when unset, empty, or whitespace-only", () => {
		expect(unitNameFrom(undefined)).toBe("unitpace");
		expect(unitNameFrom("")).toBe("unitpace");
		expect(unitNameFrom("   \t ")).toBe("unitpace");
	});

	it("trims surrounding whitespace from a configured unit name", () => {
		expect(unitNameFrom("  North Unit  ")).toBe("North Unit");
	});
});

describe("unit", () => {
	it("defaults to the generic unitpace brand when VITE_UNIT_NAME is unset", () => {
		expect(unit).toEqual({ name: "unitpace", markSrc: "/mark.svg" });
	});
});
