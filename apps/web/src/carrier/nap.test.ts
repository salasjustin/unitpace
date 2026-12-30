import { describe, expect, it } from "vitest";
import {
	AGENT_LIST_HEADINGS,
	NAP_HEADINGS,
	prismSheet,
} from "@/testing/prism-sheet";
import { readNap } from "./nap";
import type { Row } from "./read-workbook";

/** one issued policy, in the column order prism writes */
const ISSUED: Row = [
	"AG: 70100001 - REYES, MARIA CLARA",
	"10000001",
	"IS",
	"RLP",
	"PRULINK ASSURANCE ACCOUNT PLUS",
	new Date("2026-04-29T00:00:00.000Z"),
	new Date("2026-04-29T00:00:00.000Z"),
	"70100001",
	"REYES, MARIA CLARA",
	"00999",
	"SAMPLE BRANCH",
	60000,
	1,
];

const nap = (rows: readonly Row[]) =>
	prismSheet({ title: "NAP REPORT", headings: NAP_HEADINGS, rows });

describe("readNap", () => {
	it("finds the column headings past the blank rows the header block leaves", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.rows[0]?.policyNumber).toBe("10000001");
	});

	it("reads the coverage window off row 2, where nap leaves the day unpadded", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.header.coverage).toEqual({
			from: "2020-11-05",
			to: "2026-09-18",
		});
	});

	it("reads the puller's code, name and branch off the labelled header block", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.header).toMatchObject({
			pullerCode: "70100001",
			pullerName: "Maria Clara Reyes",
			branch: "00999 - SAMPLE BRANCH INC.",
		});
	});

	it("keeps the spec'd columns and drops the rest, the AG column included", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.rows[0]).toEqual({
			policyNumber: "10000001",
			accountType: "IS",
			contractTypeCode: "RLP",
			transactionDate: "2026-04-29",
			agentCode: "70100001",
			agentName: "Maria Clara Reyes",
			api: 60000,
			ccCredit: 1,
		});
	});

	it("names each product once, however many rows carry it", () => {
		const health: Row = [...ISSUED];
		health[1] = "10000079";
		health[3] = "C20";
		health[4] = "PRUHealth Prime";
		const read = readNap(nap([ISSUED, health, ISSUED]));
		expect(read.ok && read.products).toEqual([
			{ contractTypeCode: "RLP", fullName: "PRULINK ASSURANCE ACCOUNT PLUS" },
			{ contractTypeCode: "C20", fullName: "PRUHealth Prime" },
		]);
	});

	it("keeps no product name on the row itself, only in the catalogue", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.rows[0]).not.toHaveProperty("fullName");
	});

	it("takes a reversal whole: negative api against a case credit of -1", () => {
		const lapse: Row = [...ISSUED];
		lapse[2] = "LA";
		lapse[11] = -60000;
		lapse[12] = -1;
		const read = readNap(nap([lapse]));
		expect(read.ok && read.rows[0]).toMatchObject({
			accountType: "LA",
			api: -60000,
			ccCredit: -1,
		});
	});

	it("turns the transaction date serial into the manila day the cell was written for", () => {
		const read = readNap(nap([ISSUED]));
		expect(read.ok && read.rows[0]?.transactionDate).toBe("2026-04-29");
	});

	it("ends the data at the trailing blanks, never returning the copyright footer as a row", () => {
		// the footer's own key column is empty, but its text sits in column B — only the blanks stop it
		const read = readNap(nap([ISSUED, ISSUED]));
		expect(read.ok && read.rows).toHaveLength(2);
	});

	it("ends the data at the first row carrying no policy number, mid-sheet", () => {
		const blank: Row = [ISSUED[0] ?? null, null, ...ISSUED.slice(2)];
		const read = readNap(nap([ISSUED, blank, ISSUED]));
		expect(read.ok && read.rows).toHaveLength(1);
	});

	it("fails a file with no coverage window line rather than dating the snapshot itself", () => {
		const sheet = prismSheet({
			title: "NAP REPORT",
			coverage: null,
			headings: NAP_HEADINGS,
			rows: [ISSUED],
		});
		expect(readNap(sheet)).toEqual({ ok: false, reason: "no-coverage-window" });
	});

	it("reads a header block over no data rows as an empty success", () => {
		// spec/import.md §Empty is zero: nothing happened is evidence, not a failed read
		const read = readNap(nap([]));
		expect(read).toMatchObject({ ok: true, rows: [] });
	});

	it("refuses a row whose api cell holds no number, naming the column and sheet row", () => {
		const noApi: Row = [...ISSUED];
		noApi[11] = null;
		expect(readNap(nap([noApi]))).toEqual({
			ok: false,
			reason: "unreadable-cell",
			column: "API",
			sheetRow: 9,
		});
	});

	it("names the report it recognises when handed another report's columns", () => {
		const sheet = prismSheet({
			title: "AGENT LIST",
			headings: AGENT_LIST_HEADINGS,
			rows: [],
		});
		expect(readNap(sheet)).toEqual({
			ok: false,
			reason: "wrong-report",
			expected: "NAP",
			found: "AGENT_LIST",
		});
	});

	it("fails a workbook carrying no in-scope report's columns at all", () => {
		expect(readNap([["Expenses"], ["Date", "Amount"]])).toEqual({
			ok: false,
			reason: "no-column-headers",
			expected: "NAP",
		});
	});

	it("refuses a header block with no agent code, naming the label it wanted", () => {
		const sheet = nap([ISSUED]);
		sheet[3] = []; // the `Agent Code:` line — a snapshot cannot be keyed without it
		expect(readNap(sheet)).toEqual({
			ok: false,
			reason: "no-header-block",
			label: "Agent Code:",
		});
	});
});
