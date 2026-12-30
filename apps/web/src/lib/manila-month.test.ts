import { describe, expect, it } from "vitest";
import {
	daysInMonth,
	daysThrough,
	isCorrectableDay,
	isInOpenMonth,
	openMonthStart,
} from "./manila-month";

describe("isInOpenMonth", () => {
	it("holds the current month open", () => {
		expect(isInOpenMonth("2026-09-01", "2026-09-18")).toBe(true);
	});

	it("keeps last month open through the 5th", () => {
		// the mistake made on the last day of september, fixed on the 5th of october
		expect(isInOpenMonth("2026-09-30", "2026-10-05")).toBe(true);
	});

	it("closes last month from the 6th", () => {
		expect(isInOpenMonth("2026-09-30", "2026-10-06")).toBe(false);
	});

	it("closes the month before last, even inside the grace days", () => {
		expect(isInOpenMonth("2026-08-31", "2026-10-05")).toBe(false);
	});

	it("carries the grace days back across the year boundary", () => {
		expect(isInOpenMonth("2026-12-31", "2027-01-05")).toBe(true);
		expect(isInOpenMonth("2026-12-31", "2027-01-06")).toBe(false);
	});

	it("closes a month still to come", () => {
		expect(isInOpenMonth("2026-10-01", "2026-09-18")).toBe(false);
	});
});

describe("openMonthStart", () => {
	it("opens at the 1st of this month once the grace days are past", () => {
		expect(openMonthStart("2026-09-18")).toBe("2026-09-01");
	});

	it("reaches back to the 1st of last month inside the grace days", () => {
		expect(openMonthStart("2026-10-05")).toBe("2026-09-01");
		expect(openMonthStart("2026-10-06")).toBe("2026-10-01");
	});

	it("reaches back across the year boundary", () => {
		expect(openMonthStart("2027-01-03")).toBe("2026-12-01");
	});
});

describe("isCorrectableDay", () => {
	it("takes a past day inside the open month", () => {
		expect(isCorrectableDay("2026-09-17", "2026-09-18")).toBe(true);
	});

	it("leaves today to the agent still counting it", () => {
		expect(isCorrectableDay("2026-09-18", "2026-09-18")).toBe(false);
	});

	it("turns down a past day the month closed on", () => {
		expect(isCorrectableDay("2026-09-30", "2026-10-06")).toBe(false);
	});
});

describe("daysInMonth", () => {
	it("counts a 31-day month and a 30-day one", () => {
		expect(daysInMonth("2026-01")).toBe(31);
		expect(daysInMonth("2026-09")).toBe(30);
	});

	it("counts february in a leap year and out of one", () => {
		expect(daysInMonth("2024-02")).toBe(29);
		expect(daysInMonth("2026-02")).toBe(28);
	});
});

describe("daysThrough", () => {
	it("counts both ends, so one day is one", () => {
		expect(daysThrough("2026-09-15", "2026-09-15")).toBe(1);
		expect(daysThrough("2026-09-01", "2026-09-30")).toBe(30);
	});

	it("runs across months and a leap february", () => {
		expect(daysThrough("2026-01-01", "2026-09-30")).toBe(273);
		expect(daysThrough("2024-01-01", "2024-12-31")).toBe(366);
	});

	it("reads nothing elapsed for a day before the start", () => {
		expect(daysThrough("2026-09-01", "2026-08-31")).toBe(0);
	});
});
