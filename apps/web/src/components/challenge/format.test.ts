import { describe, expect, it } from "vitest";
import {
	elapsedPercent,
	isMet,
	phaseOf,
	placeWords,
	prizeLines,
	rangeLabel,
	startsInLabel,
} from "./format";

const sprint = { startDate: "2026-09-07", endDate: "2026-09-30" };

describe("phaseOf", () => {
	it("is upcoming before the start, running through the end day, ended after it", () => {
		expect(phaseOf(sprint, "2026-09-06")).toBe("upcoming");
		expect(phaseOf(sprint, "2026-09-07")).toBe("running");
		expect(phaseOf(sprint, "2026-09-30")).toBe("running");
		expect(phaseOf(sprint, "2026-10-01")).toBe("ended");
	});
});

describe("rangeLabel", () => {
	it("names the month once when both days share it", () => {
		expect(rangeLabel("2026-09-07", "2026-09-30")).toBe("7–30 Sep");
	});

	it("names both months when the range crosses one", () => {
		expect(rangeLabel("2026-09-28", "2026-10-04")).toBe("28 Sep–4 Oct");
	});

	it("reads a one-day challenge as its day", () => {
		expect(rangeLabel("2026-09-07", "2026-09-07")).toBe("7 Sep");
	});

	it("adds the year once, or to each end when the range crosses one", () => {
		expect(rangeLabel("2026-09-07", "2026-09-30", { year: true })).toBe(
			"7–30 Sep 2026",
		);
		expect(rangeLabel("2026-12-28", "2027-01-03", { year: true })).toBe(
			"28 Dec 2026–3 Jan 2027",
		);
	});
});

describe("startsInLabel", () => {
	it("counts the days to the start", () => {
		expect(startsInLabel("2026-10-01", "2026-09-21")).toBe("in 10 days");
		expect(startsInLabel("2026-09-22", "2026-09-21")).toBe("tomorrow");
	});
});

describe("placeWords", () => {
	it("says the place, and a tie after it", () => {
		expect(placeWords(1, false)).toBe("1st");
		expect(placeWords(2, true)).toBe("2nd, tied");
		expect(placeWords(3, false)).toBe("3rd");
		expect(placeWords(11, false)).toBe("11th");
		expect(placeWords(22, false)).toBe("22nd");
	});
});

describe("isMet", () => {
	it("is met at the goal and above", () => {
		expect(isMet(5000, { points: 5000 })).toBe(true);
		expect(isMet(4999, { points: 5000 })).toBe(false);
	});
});

describe("prizeLines", () => {
	it("splits each sentence at its colon into condition and reward", () => {
		expect(
			prizeLines(
				"10 of 16: buffet treat. 10 of 16 and an issued case of ₱36,000 API: ₱2,020 and the buffet treat.",
			),
		).toEqual([
			{ kind: "tier", condition: "10 of 16", reward: "buffet treat" },
			{
				kind: "tier",
				condition: "10 of 16 and an issued case of ₱36,000 API",
				reward: "₱2,020 and the buffet treat",
			},
		]);
	});

	it("keeps a sentence with no colon as its own line among tiers", () => {
		expect(
			prizeLines("Top agent: dinner.\nEveryone else gets a shout-out"),
		).toEqual([
			{ kind: "tier", condition: "Top agent", reward: "dinner" },
			{ kind: "line", text: "Everyone else gets a shout-out" },
		]);
	});

	it("is null where no sentence has a colon, and for a colon with nothing on one side", () => {
		expect(prizeLines("Buffet treat for 10 of 16. Bring a friend.")).toBeNull();
		expect(prizeLines("Prize: ")).toBeNull();
		expect(prizeLines("Dinner at 7:30")).toBeNull();
	});
});

describe("elapsedPercent", () => {
	it("is 0 before the start, the share of days gone while running, 100 once ended", () => {
		expect(elapsedPercent("2026-04-01", "2026-04-15", "2026-03-30")).toBe(0);
		expect(elapsedPercent("2026-04-01", "2026-04-15", "2026-04-09")).toBe(60);
		expect(elapsedPercent("2026-04-01", "2026-04-15", "2026-04-15")).toBe(100);
		expect(elapsedPercent("2026-04-01", "2026-04-15", "2026-04-16")).toBe(100);
	});
});
