import { personName } from "./person-name";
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

/** a nap row's kept columns — spec/import.md §Minimum data. every other column stays in the browser */
export interface NapRow {
	policyNumber: string;
	accountType: string;
	contractTypeCode: string;
	transactionDate: string;
	agentCode: string;
	agentName: string;
	api: number;
	ccCredit: number;
}

/**
 * a carrier product as the file names it, kept once per code rather than down every row
 * (spec/import.md §Minimum data). this is what seeds the Plans catalogue, and it is the only use
 * Type Desc has: a code maps to one name across the whole reference pull (§Product vocabularies)
 */
export interface NapProduct {
	contractTypeCode: string;
	fullName: string;
}

export type NapRead =
	| { ok: true; header: ReportHeader; rows: NapRow[]; products: NapProduct[] }
	| ReadFailure;

export function readNap(rows: Row[]): NapRead {
	const report = readReport(rows, "NAP");
	if (!report.ok) return report;
	const named = mapRows(report.rows, (row) => ({
		contractTypeCode: text(row, "Contract Type Code"),
		fullName: text(row, "Type Desc"),
	}));
	if (!named.ok) return named;
	const kept = mapRows(report.rows, (row) => ({
		policyNumber: text(row, "Policy Number"),
		accountType: text(row, "Account Type"),
		contractTypeCode: text(row, "Contract Type Code"),
		transactionDate: day(row, "Transaction Date"),
		agentCode: text(row, "Agent Code"),
		agentName: personName(text(row, "Agent Name")),
		api: amount(row, "API"),
		ccCredit: amount(row, "CCCredit"),
	}));
	if (!kept.ok) return kept;
	return {
		ok: true,
		header: report.header,
		rows: kept.rows,
		products: distinctProducts(named.rows),
	};
}

/** one entry per code, taking the first name the file gives it and keeping the file's order */
function distinctProducts(named: NapProduct[]): NapProduct[] {
	const byCode = new Map<string, NapProduct>();
	for (const product of named) {
		if (!byCode.has(product.contractTypeCode))
			byCode.set(product.contractTypeCode, product);
	}
	return [...byCode.values()];
}
