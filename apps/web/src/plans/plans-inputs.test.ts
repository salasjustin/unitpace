import { describe, expect, it } from "vitest";
import { planKeyInput, savePlanByCodeInput } from "./plans-inputs";

const edits = {
	fullName: "PRULink Assure Account",
	shortName: "Assure",
	type: "investment_linked",
	currency: "PHP",
};

describe("savePlanByCodeInput", () => {
	it("drops a code sent among the fields, keeping the one the plan is keyed by", () => {
		expect(
			savePlanByCodeInput.parse({
				napCode: "PL04",
				values: { ...edits, napCode: "PL99" },
			}),
		).toEqual({ napCode: "PL04", values: edits });
	});

	it("refuses an edit that names no plan", () => {
		expect(savePlanByCodeInput.safeParse({ values: edits }).success).toBe(
			false,
		);
	});
});

describe("planKeyInput", () => {
	it("trims the code the retire and restore writes are keyed by", () => {
		expect(planKeyInput.parse({ napCode: " PL04 " })).toEqual({
			napCode: "PL04",
		});
	});

	// a blank reaching the update comes back as "no plan is held under product code ", which reads
	// as a catalogue fault rather than an empty field
	it("refuses a blank code instead of looking one up", () => {
		expect(planKeyInput.safeParse({ napCode: "   " }).success).toBe(false);
	});
});
