import { describe, expect, it } from "vitest";
import { refusalWording } from "./catalogue-refusals";

describe("refusalWording", () => {
	it("names how many challenges pay for an activity the um tried to delete", () => {
		expect(
			refusalWording({
				ok: false,
				reason: "activity_in_challenge",
				challengeCount: 1,
			}),
		).toBe(
			"1 challenge pays points for it. Take it out of that challenge, then press Delete again.",
		);
		expect(
			refusalWording({
				ok: false,
				reason: "activity_in_challenge",
				challengeCount: 3,
			}),
		).toBe(
			"3 challenges pay points for it. Take it out of those challenges, then press Delete again.",
		);
	});

	it("says how often a variant was logged, and that it stays", () => {
		expect(
			refusalWording({ ok: false, reason: "variant_in_use", loggedCount: 1 }),
		).toBe("Logged 1 time, so it can’t be deleted.");
		expect(
			refusalWording({ ok: false, reason: "variant_in_use", loggedCount: 12 }),
		).toBe("Logged 12 times, so it can’t be deleted.");
	});

	it("says a built-in variant stays", () => {
		expect(refusalWording({ ok: false, reason: "built_in" })).toBe(
			"This variant is built in, so it stays.",
		);
	});

	it("says how many challenges narrow to a variant", () => {
		expect(
			refusalWording({
				ok: false,
				reason: "variant_in_challenge",
				challengeCount: 1,
			}),
		).toBe("Used in 1 challenge, so it can’t be deleted.");
		expect(
			refusalWording({
				ok: false,
				reason: "variant_in_challenge",
				challengeCount: 2,
			}),
		).toBe("Used in 2 challenges, so it can’t be deleted.");
	});
});
