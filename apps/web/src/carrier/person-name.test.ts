import { describe, expect, it } from "vitest";
import { personName } from "./person-name";

describe("personName", () => {
	it("capitalizes each word of a prism caps name, order kept", () => {
		expect(personName("MARIA CLARA SANTOS REYES")).toBe(
			"Maria Clara Santos Reyes",
		);
	});

	it("trims, collapses inner whitespace, and lifts a lowercase first letter", () => {
		expect(personName("  marco   DEL\tROSARIO CRUZ ")).toBe(
			"Marco Del Rosario Cruz",
		);
	});

	it("capitalizes after a hyphen or an apostrophe", () => {
		expect(personName("MARY-ANN O'NEIL")).toBe("Mary-Ann O'Neil");
	});

	it("lowercases a non-ascii letter too", () => {
		expect(personName("ÑORA DE LA PEÑA")).toBe("Ñora De La Peña");
	});

	it("writes jr and sr as Jr. and Sr., with or without the period", () => {
		expect(personName("ROBERTO BAUTISTA MENDOZA JR.")).toBe(
			"Roberto Bautista Mendoza Jr.",
		);
		expect(personName("ROBERTO BAUTISTA MENDOZA JR")).toBe(
			"Roberto Bautista Mendoza Jr.",
		);
		expect(personName("JOSE RIZAL SR")).toBe("Jose Rizal Sr.");
		expect(personName("JOSE RIZAL SR.")).toBe("Jose Rizal Sr.");
	});

	it("keeps a roman numeral suffix uppercase", () => {
		expect(personName("JUAN DELA CRUZ II")).toBe("Juan Dela Cruz II");
		expect(personName("JUAN DELA CRUZ III")).toBe("Juan Dela Cruz III");
		expect(personName("JUAN DELA CRUZ IV")).toBe("Juan Dela Cruz IV");
		expect(personName("JUAN DELA CRUZ V")).toBe("Juan Dela Cruz V");
	});

	it("writes nap's last-name-first form as the agent list writes the same person", () => {
		expect(personName("MENDOZA JR., ROBERTO BAUTISTA")).toBe(
			"Roberto Bautista Mendoza Jr.",
		);
		expect(personName("ROBERTO BAUTISTA MENDOZA JR.")).toBe(
			"Roberto Bautista Mendoza Jr.",
		);
		expect(personName("RIZAL SR, JOSE")).toBe("Jose Rizal Sr.");
		expect(personName("DELA CRUZ III, JUAN")).toBe("Juan Dela Cruz III");
		expect(personName("REYES, MARIA CLARA SANTOS")).toBe(
			"Maria Clara Santos Reyes",
		);
	});

	it("keeps the order of a name with more than one comma", () => {
		expect(personName("MENDOZA, JR., ROBERTO")).toBe("Mendoza, Jr., Roberto");
	});

	it("keeps an empty name empty", () => {
		expect(personName("")).toBe("");
		expect(personName("   ")).toBe("");
	});
});
