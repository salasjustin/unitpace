import type { Row } from "./read-workbook";
import {
	amount,
	day,
	mapRows,
	type ReadFailure,
	type ReportHeader,
	readReport,
	text,
} from "./report";

/**
 * what may leave the browser: joined to a nap row on policy number (spec/import.md §Minimum data).
 * client name is read from no cell and appears in no type here
 */
export interface PolicyIssuedKept {
	policyNumber: string;
	modalPremium: number;
	sumAssured: number;
}

/**
 * the cross-check's half, read in the browser and never sent — the warning naming policies this
 * report lists that nap has not reported yet (spec/import.md §Cross-check on NAP). it sits in its
 * own object so the sendable half is a whole value a later slice can hand to a server function:
 * nothing it could pass carries the date.
 */
export interface PolicyIssuedNeverSent {
	policyNumber: string;
	firstIssueDate: string;
}

export interface PolicyIssuedRow {
	kept: PolicyIssuedKept;
	neverSent: PolicyIssuedNeverSent;
}

export type PoliciesIssuedRead =
	| { ok: true; header: ReportHeader; rows: PolicyIssuedRow[] }
	| ReadFailure;

export function readPoliciesIssued(rows: Row[]): PoliciesIssuedRead {
	const report = readReport(rows, "POLICIES_ISSUED");
	if (!report.ok) return report;
	const read = mapRows(report.rows, (row) => {
		const policyNumber = text(row, "Policy Number");
		return {
			kept: {
				policyNumber,
				modalPremium: amount(row, "Modal Premium"),
				sumAssured: amount(row, "Sum Assured"),
			},
			neverSent: {
				policyNumber,
				firstIssueDate: day(row, "First Issue Date"),
			},
		};
	});
	if (!read.ok) return read;
	return { ok: true, header: report.header, rows: read.rows };
}
