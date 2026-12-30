import { describe, expect, it } from "vitest";
import {
	compactPesoLabel,
	coverageLabel,
	keptSinceLabel,
	moveToSlotLabel,
	wholePesoLabel,
	wrongSlotMessage,
} from "./format";

describe("compactPesoLabel", () => {
	it("reads the figures the performance screen draws", () => {
		expect(compactPesoLabel(0)).toBe("₱0");
		expect(compactPesoLabel(4_000)).toBe("₱4k");
		expect(compactPesoLabel(13_200)).toBe("₱13.2k");
		expect(compactPesoLabel(14_700)).toBe("₱14.7k");
		expect(compactPesoLabel(176_000)).toBe("₱176k");
		expect(compactPesoLabel(600_000)).toBe("₱600k");
		expect(compactPesoLabel(1_690_000)).toBe("₱1.69M");
	});

	it("rounds to three figures rather than to the unit", () => {
		// the fourth figure decides the third and then goes
		expect(compactPesoLabel(162_800)).toBe("₱163k");
		expect(compactPesoLabel(14_666.67)).toBe("₱14.7k");
		expect(compactPesoLabel(1_684_000)).toBe("₱1.68M");
	});

	it("carries no unit under a thousand, and picks the unit off the rounded figure", () => {
		expect(compactPesoLabel(950)).toBe("₱950");
		// rounding up across the thousand takes the k with it, rather than reading ₱1,000
		expect(compactPesoLabel(999.6)).toBe("₱1k");
	});

	it("keeps a reversal's sign rather than reading it as an error", () => {
		expect(compactPesoLabel(-13_200)).toBe("-₱13.2k");
	});
});

describe("wholePesoLabel", () => {
	it("spells an amount out without the centavos no screen there shows", () => {
		expect(wholePesoLabel(36_000)).toBe("₱36,000");
		expect(wholePesoLabel(600_000)).toBe("₱600,000");
		expect(wholePesoLabel(5_400_000)).toBe("₱5,400,000");
		expect(wholePesoLabel(0)).toBe("₱0");
	});
});

describe("coverageLabel", () => {
	it("reads a window inside one year as a range, with the year on the end alone", () => {
		expect(coverageLabel({ from: "2026-01-01", to: "2026-09-15" })).toBe(
			"1 Jan – 15 Sep 2026",
		);
	});

	it("keeps the start's year once the window crosses one", () => {
		expect(coverageLabel({ from: "2020-11-05", to: "2026-09-15" })).toBe(
			"5 Nov 2020 – 15 Sep 2026",
		);
	});
});

describe("the report's short name in a sentence", () => {
	it("names both reports without an article the acronym would leave hanging", () => {
		expect(wrongSlotMessage("NAP 15 Sep.xlsx", "NAP", "AGENT_LIST")).toBe(
			"NAP 15 Sep.xlsx is NAP, not Agent List. Nothing was sent.",
		);
	});

	it("names the slot the file belongs in rather than the report alone", () => {
		expect(moveToSlotLabel("NAP")).toBe("Put it in the NAP slot");
		expect(moveToSlotLabel("POLICIES_ISSUED")).toBe(
			"Put it in the Policies Issued slot",
		);
	});
});

/**
 * the local-time constructor on purpose: the line is formatted in the browser's own zone, so a
 * fixture built at utc would test a different day wherever the suite runs
 */
const at = (
	year: number,
	month: number,
	day: number,
	hour: number,
	minute: number,
) => new Date(year, month - 1, day, hour, minute);

describe("keptSinceLabel", () => {
	// icu separates the meridiem with a narrow no-break space, which no literal in a test survives
	const STARTED = /^Kept in this browser since 10:42.AM/;

	it("names only the time while the draft was started today", () => {
		const line = keptSinceLabel(
			at(2026, 9, 15, 10, 42).toISOString(),
			at(2026, 9, 15, 16, 5),
		);

		expect(line).toMatch(
			new RegExp(`${STARTED.source}\\. Nothing written yet\\.$`),
		);
	});

	it("names the day too once the draft has outlived it", () => {
		const line = keptSinceLabel(
			at(2026, 9, 15, 10, 42).toISOString(),
			at(2026, 9, 18, 9, 0),
		);

		expect(line).toMatch(
			new RegExp(`${STARTED.source} on 15 Sep\\. Nothing written yet\\.$`),
		);
	});

	it("names the day for a draft from earlier the same hour of another month", () => {
		const line = keptSinceLabel(
			at(2026, 8, 31, 10, 42).toISOString(),
			at(2026, 9, 1, 10, 42),
		);

		expect(line).toMatch(
			new RegExp(`${STARTED.source} on 31 Aug\\. Nothing written yet\\.$`),
		);
	});
});
