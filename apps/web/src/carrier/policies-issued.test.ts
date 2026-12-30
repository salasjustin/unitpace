import { describe, expect, it } from "vitest";
import { POLICIES_ISSUED_HEADINGS, prismSheet } from "@/testing/prism-sheet";
import { readPoliciesIssued } from "./policies-issued";
import type { Row } from "./read-workbook";

const CLIENT = "DELA CRUZ, JUANA INVENTADA";

/** one issued policy, in the column order prism writes */
const ISSUED: Row = [
	"AG: 70100001 - REYES, MARIA CLARA",
	"10000001",
	"PLPP",
	"PHP",
	CLIENT,
	new Date("2026-04-29T00:00:00.000Z"),
	"MONTHLY",
	5000,
	600000,
	60000,
];

const policiesIssued = (rows: readonly Row[]) =>
	prismSheet({
		title: "POLICIES ISSUED REPORT",
		headings: POLICIES_ISSUED_HEADINGS,
		rows,
	});

describe("readPoliciesIssued", () => {
	it("keeps sum assured and modal premium against the policy number", () => {
		const read = readPoliciesIssued(policiesIssued([ISSUED]));
		expect(read.ok && read.rows[0]?.kept).toEqual({
			policyNumber: "10000001",
			modalPremium: 5000,
			sumAssured: 600000,
		});
	});

	it("holds the first issue date apart, where the cross-check reads it and no send can", () => {
		const read = readPoliciesIssued(policiesIssued([ISSUED]));
		expect(read.ok && read.rows[0]?.neverSent).toEqual({
			policyNumber: "10000001",
			firstIssueDate: "2026-04-29",
		});
	});

	it("returns the client name nowhere in the read, whatever is asked of it", () => {
		const read = readPoliciesIssued(policiesIssued([ISSUED]));
		expect(JSON.stringify(read)).not.toContain(CLIENT);
	});
});
