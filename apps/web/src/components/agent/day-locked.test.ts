import { describe, expect, it } from "vitest";
import { DayLockedError, isDayLocked } from "./day-locked";

describe("isDayLocked", () => {
	it("knows a closed day", () => {
		expect(isDayLocked(new DayLockedError())).toBe(true);
	});

	it("reads the brand, so a throw that crossed a boundary still answers", () => {
		expect(
			isDayLocked({
				message: new DayLockedError().message,
				dayLocked: true,
			}),
		).toBe(true);
	});

	it("does not mistake any other failure for one", () => {
		expect(isDayLocked(new Error("day_locked"))).toBe(false);
		expect(isDayLocked(new TypeError("fetch failed"))).toBe(false);
		expect(isDayLocked("day_locked")).toBe(false);
		expect(isDayLocked(null)).toBe(false);
		expect(isDayLocked(undefined)).toBe(false);
		expect(isDayLocked({ dayLocked: "yes" })).toBe(false);
	});

	it("carries a message of its own, and takes one", () => {
		expect(new DayLockedError().message).not.toBe("");
		expect(new DayLockedError("closed at midnight").message).toBe(
			"closed at midnight",
		);
	});
});
