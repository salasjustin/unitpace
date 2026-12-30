import { describe, expect, it } from "vitest";
import {
	addJourneyItemInput,
	moveJourneyItemInput,
	renameJourneyItemInput,
	reorderJourneyItemsInput,
} from "./journey-inputs";

describe("addJourneyItemInput", () => {
	it("takes a tick or a dated tick, the name trimmed and its capitals kept", () => {
		for (const kind of ["tick", "dated"] as const) {
			expect(
				addJourneyItemInput.parse({
					group: "exam",
					name: " NBI clearance ",
					kind,
				}),
			).toEqual({ group: "exam", name: "NBI clearance", kind, note: null });
		}
	});

	it("refuses the kinds the board furnishes: a payment and the coding pair", () => {
		for (const kind of ["payment", "coded-on", "agent-code"]) {
			expect(
				addJourneyItemInput.safeParse({ group: "exam", name: "Fee", kind })
					.success,
			).toBe(false);
		}
	});
});

describe("a journey item's name", () => {
	const named = (name: string) =>
		renameJourneyItemInput.safeParse({
			itemId: "exam-results",
			name,
			note: null,
		});

	it("is 1 to 80 characters once trimmed", () => {
		expect(named(`  ${"a".repeat(80)}  `).success).toBe(true);
		expect(named("a".repeat(81)).success).toBe(false);
		expect(named("   ").success).toBe(false);
	});
});

describe("a journey item's note", () => {
	const noted = (note: unknown) =>
		renameJourneyItemInput.safeParse({
			itemId: "exam-results",
			name: "Results",
			note,
		});

	it("is trimmed, and blank or null is no note", () => {
		expect(noted("  Form 0930 on IIAP routes  ").data?.note).toBe(
			"Form 0930 on IIAP routes",
		);
		expect(noted("   ").data?.note).toBeNull();
		expect(noted(null).data?.note).toBeNull();
	});

	it("is 120 characters at most once trimmed", () => {
		expect(noted(` ${"a".repeat(120)} `).success).toBe(true);
		expect(noted("a".repeat(121)).success).toBe(false);
	});

	it("must be stated on a rename, so leaving it out never clears one", () => {
		expect(
			renameJourneyItemInput.safeParse({
				itemId: "exam-results",
				name: "Results",
			}).success,
		).toBe(false);
	});

	it("is optional on an add, absent or blank reading as no note", () => {
		const added = (note?: string) =>
			addJourneyItemInput.parse({
				group: "exam",
				name: "Exam permit",
				kind: "tick",
				...(note === undefined ? {} : { note }),
			}).note;

		expect([added(), added(" "), added(" Excel file ")]).toEqual([
			null,
			null,
			"Excel file",
		]);
	});
});

describe("no write reaches a group outside the funnel's eight", () => {
	const outside = ["orientation", "Exam", "", "__proto__"];

	it("refuses one on add, move and reorder alike", () => {
		for (const group of outside) {
			expect(
				[
					addJourneyItemInput.safeParse({
						group,
						name: "Orientation",
						kind: "tick",
					}),
					moveJourneyItemInput.safeParse({
						itemId: "exam-results",
						toGroup: group,
					}),
					reorderJourneyItemsInput.safeParse({
						group,
						orderedIds: ["exam-results"],
					}),
				].map((parsed) => parsed.success),
			).toEqual([false, false, false]);
		}
	});

	it("takes each of the eight on the same three", () => {
		for (const group of [
			"career-preview",
			"application",
			"exam",
			"mtm-debriefing",
			"btc",
			"licensing",
			"rop-1",
			"coding",
		]) {
			expect(
				[
					addJourneyItemInput.safeParse({
						group,
						name: "Orientation",
						kind: "tick",
					}),
					moveJourneyItemInput.safeParse({
						itemId: "exam-results",
						toGroup: group,
					}),
					reorderJourneyItemsInput.safeParse({
						group,
						orderedIds: ["exam-results"],
					}),
				].map((parsed) => parsed.success),
			).toEqual([true, true, true]);
		}
	});
});
