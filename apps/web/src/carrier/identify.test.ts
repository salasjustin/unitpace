import { describe, expect, it } from "vitest";
import {
	AGENT_LIST_HEADINGS,
	NAP_HEADINGS,
	POLICIES_ISSUED_HEADINGS,
	prismSheet,
} from "@/testing/prism-sheet";
import { identify } from "./identify";
import type { Row } from "./read-workbook";

/** one nap transaction, in the column order prism writes */
const NAP_ROW: Row = [
	"AG: 70100001 - REYES, MARIA CLARA",
	"10000001",
	"NB",
	"PLPP",
	"PRULIFE INVENTADA",
	new Date("2026-04-29T00:00:00.000Z"),
	null,
	"70100002",
	"SANTOS, ANA LUISA",
	"00999",
	"SAMPLE BRANCH INC.",
	60000,
	1,
];

/** one appointed agent, in the column order prism writes */
const AGENT_LIST_ROW: Row = [
	"SANTOS, ANA LUISA",
	"70100002",
	new Date("1993-02-26T00:00:00.000Z"),
	new Date("2021-09-07T00:00:00.000Z"),
	null,
	"09150000000",
];

/** one issued policy, in the column order prism writes */
const POLICY_ISSUED_ROW: Row = [
	"AG: 70100001 - REYES, MARIA CLARA",
	"10000079",
	"PLPP",
	"PHP",
	"DELA CRUZ, JUANA INVENTADA",
	new Date("2026-04-29T00:00:00.000Z"),
	"MONTHLY",
	5000,
	600000,
	60000,
];

describe("identify", () => {
	it("names a nap sheet and reads it", () => {
		const found = identify(
			prismSheet({
				title: "NAP REPORT",
				headings: NAP_HEADINGS,
				rows: [NAP_ROW],
			}),
		);
		expect(found.ok && found.report).toBe("NAP");
		expect(
			found.ok && found.report === "NAP" && found.rows[0]?.policyNumber,
		).toBe("10000001");
	});

	it("names an agent list sheet and reads it", () => {
		const found = identify(
			prismSheet({
				title: "AGENT LIST",
				coverage: "November 05, 2020 to September 18, 2026",
				headings: AGENT_LIST_HEADINGS,
				rows: [AGENT_LIST_ROW],
			}),
		);
		expect(found.ok && found.report).toBe("AGENT_LIST");
		expect(
			found.ok && found.report === "AGENT_LIST" && found.rows[0]?.agentCode,
		).toBe("70100002");
	});

	// nap and policies issued both spell their first heading `AG`, so only the whole set tells them apart
	it("names a policies issued sheet rather than the nap it opens like", () => {
		const found = identify(
			prismSheet({
				title: "POLICIES ISSUED REPORT",
				headings: POLICIES_ISSUED_HEADINGS,
				rows: [POLICY_ISSUED_ROW],
			}),
		);
		expect(found.ok && found.report).toBe("POLICIES_ISSUED");
		expect(
			found.ok &&
				found.report === "POLICIES_ISSUED" &&
				found.rows[0]?.kept.sumAssured,
		).toBe(600000);
	});

	it("refuses a sheet whose headings are no report's", () => {
		const found = identify(
			prismSheet({
				title: "INFORCE POLICY LISTING",
				headings: ["AG", "Policy Number", "Status", "Paid To Date"],
				rows: [["AG: 70100001 - REYES, MARIA CLARA", "10000001", "IF", null]],
			}),
		);
		expect(found).toEqual({ ok: false, reason: "unknown-report" });
	});

	// the screen tells the two apart: unknown means the wrong file, this means a damaged one
	it("hands back the reader's own failure rather than calling a damaged sheet unknown", () => {
		const damaged: Row = [...NAP_ROW];
		damaged[11] = "60,000.00";
		const found = identify(
			prismSheet({
				title: "NAP REPORT",
				headings: NAP_HEADINGS,
				rows: [damaged],
			}),
		);
		expect(found).toEqual({
			ok: false,
			reason: "unreadable-cell",
			column: "API",
			sheetRow: 9,
		});
	});
});
