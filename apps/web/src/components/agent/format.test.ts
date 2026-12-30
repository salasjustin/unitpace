import { describe, expect, it } from "vitest";
import {
	clockLabel,
	dateLineLabel,
	eventDayLabel,
	fullDayLabel,
	monthToDateLabel,
	shortDateLineLabel,
	weekdayDayLabel,
} from "./format";

describe("dateLineLabel", () => {
	it("reads the day long, and cut short for a phone", () => {
		expect(dateLineLabel("2026-09-21")).toBe("Monday, 21 September");
		expect(shortDateLineLabel("2026-09-21")).toBe("Mon, 21 Sep");
	});
});

describe("fullDayLabel", () => {
	it("spells the weekday and the month out, with no year", () => {
		expect(fullDayLabel("2026-09-16")).toBe("Wednesday 16 September");
	});

	it("reads a single-digit day without padding it", () => {
		expect(fullDayLabel("2026-03-01")).toBe("Sunday 1 March");
	});
});

describe("monthToDateLabel", () => {
	it("runs from the first of the month to the day being read", () => {
		expect(monthToDateLabel("2026-09", "2026-09-16")).toBe("1–16 Sep");
	});

	it("reads the first of the month as the one day it is", () => {
		expect(monthToDateLabel("2026-09", "2026-09-01")).toBe("1 Sep");
	});

	it("names september in full rather than en-GB's `Sept`", () => {
		expect(monthToDateLabel("2026-09", "2026-09-30")).toBe("1–30 Sep");
		expect(monthToDateLabel("2026-01", "2026-01-31")).toBe("1–31 Jan");
	});
});

describe("eventDayLabel", () => {
	it("heads a past day by name and today by the day it is", () => {
		expect(eventDayLabel("2026-09-21", "2026-09-24")).toBe("Mon 21 Sep");
		expect(eventDayLabel("2026-09-24", "2026-09-24")).toBe("Today, Thu 24 Sep");
	});
});

describe("weekdayDayLabel", () => {
	it("leads with the short weekday, day before month", () => {
		expect(weekdayDayLabel("2026-10-04")).toBe("Sun 4 Oct");
	});
});

describe("clockLabel", () => {
	it("reads a 24-hour hh:mm on a 12-hour clock", () => {
		expect(clockLabel("14:00")).toBe("2:00 PM");
		expect(clockLabel("09:30")).toBe("9:30 AM");
	});

	it("reads noon and midnight as a person says them", () => {
		expect(clockLabel("12:15")).toBe("12:15 PM");
		expect(clockLabel("00:05")).toBe("12:05 AM");
	});
});
