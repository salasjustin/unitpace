import { manilaDate } from "@/lib/manila-day";
import { personName } from "./person-name";
import type { CellValue, Row } from "./read-workbook";

export type ReportType = "NAP" | "AGENT_LIST" | "POLICIES_ISSUED";

/**
 * every column heading prism writes in row 8, per report. a row is that report's heading row when
 * it carries all of them, so a report prism later adds a column to still reads, and the three lists
 * stay distinguishable: no list is a subset of another.
 */
const HEADINGS = {
	NAP: [
		"AG",
		"Policy Number",
		"Account Type",
		"Contract Type Code",
		"Type Desc",
		"Transaction Date",
		"Temp Receipt Date",
		"Agent Code",
		"Agent Name",
		"SUCode",
		"Branch Name",
		"API",
		"CCCredit",
	],
	AGENT_LIST: [
		"Agent Name",
		"Agent Code",
		"Birthday",
		"Date Appointed",
		"Date Terminated",
		"Contacts",
	],
	POLICIES_ISSUED: [
		"AG",
		"Policy Number",
		"Plan Code",
		"Currency",
		"Client Name",
		"First Issue Date",
		"Mode",
		"Modal Premium",
		"Sum Assured",
		"API",
	],
} as const satisfies Record<ReportType, readonly string[]>;

/** the column that ends the data: the first row leaving it empty is past the last data row */
const KEY_COLUMN: Record<ReportType, string> = {
	NAP: "Policy Number",
	AGENT_LIST: "Agent Code",
	POLICIES_ISSUED: "Policy Number",
};

/**
 * the english month names prism writes, in order. spelled out rather than parsed by `new Date`,
 * whose reading of `November 5, 2020` follows the host's locale and zone
 */
const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
];

// nap and policies issued write `November 5, 2020`, agent list `November 05, 2020`
const WINDOW = /^([a-z]+) (\d{1,2}), (\d{4}) to ([a-z]+) (\d{1,2}), (\d{4})$/i;

/** the snapshot's coverage window, both ends yyyy-mm-dd (spec/import.md §Ingest is an event) */
export interface CoverageWindow {
	from: string;
	to: string;
}

const isoDay = (month?: string, date?: string, year?: string) => {
	const index = month ? MONTHS.indexOf(month.toLowerCase()) : -1;
	if (index < 0 || !date || !year) return null;
	return `${year}-${String(index + 1).padStart(2, "0")}-${date.padStart(2, "0")}`;
};

function parseCoverage(rows: Row[], before: number): CoverageWindow | null {
	for (const row of rows.slice(0, before)) {
		for (const cell of row) {
			if (typeof cell !== "string") continue;
			const parts = WINDOW.exec(cell.trim());
			if (!parts) continue;
			const from = isoDay(parts[1], parts[2], parts[3]);
			const to = isoDay(parts[4], parts[5], parts[6]);
			if (from && to) return { from, to };
		}
	}
	return null;
}

/** one data row, its cells keyed by the heading above them */
export interface DataRow {
	/** 1-based, as excel numbers it — the row a reader names when a cell is unreadable */
	sheetRow: number;
	cells: Record<string, CellValue>;
}

/** rows 4-6: the label in column A, its value in column B */
const BLOCK_LABELS = {
	pullerCode: "Agent Code:",
	pullerName: "Agent Name:",
	branch: "Branch:",
} as const;

/** the five-line header block prism opens every report with, kept on the snapshot */
export interface ReportHeader extends Record<
	keyof typeof BLOCK_LABELS,
	string
> {
	coverage: CoverageWindow;
}

function labelledValue(rows: Row[], before: number, label: string) {
	for (const row of rows.slice(0, before)) {
		const at = row.findIndex(
			(cell) => typeof cell === "string" && cell.trim() === label,
		);
		const value = at < 0 ? null : row[at + 1];
		if (typeof value === "string" && value.trim() !== "") return value.trim();
	}
	return null;
}

/**
 * why a file could not be read. phase C renders these; nothing here throws, so a bad upload is a
 * message on the import screen rather than a broken page (spec/import.md §Applying each report)
 */
export type ReadFailure =
	/** no row carries any in-scope report's headings — not a prism export at all */
	| { ok: false; reason: "no-column-headers"; expected: ReportType }
	/** the headings are another in-scope report's: the admin picked the wrong file */
	| {
			ok: false;
			reason: "wrong-report";
			expected: ReportType;
			found: ReportType;
	  }
	| { ok: false; reason: "no-coverage-window" }
	/** a snapshot is keyed on the puller's code, so a header block missing one is unusable */
	| { ok: false; reason: "no-header-block"; label: string }
	/** a kept column holding something its reader cannot use — the whole file is refused, because
	 * dropping the row would under-report production and guessing the cell would misreport it */
	| { ok: false; reason: "unreadable-cell"; column: string; sheetRow: number };

export interface ReportBody {
	ok: true;
	header: ReportHeader;
	rows: DataRow[];
}

/**
 * thrown by the cell readers and caught by `mapRows`, which is the only caller — a reader's own
 * loop reads each kept cell as its type rather than threading a failure through every field
 */
class UnreadableCell extends Error {
	constructor(
		readonly column: string,
		readonly sheetRow: number,
	) {
		super(`${column}, sheet row ${sheetRow}`);
	}
}

/** a code or a name. a cell prism wrote as a number reads as its digits, which is lossless here */
export function text(row: DataRow, column: string): string {
	const cell = row.cells[column];
	if (typeof cell === "string" && cell.trim() !== "") return cell.trim();
	if (typeof cell === "number") return String(cell);
	throw new UnreadableCell(column, row.sheetRow);
}

/** peso, or a case count. negative is ordinary: a reversal is a row with the sign flipped */
export function amount(row: DataRow, column: string): number {
	const cell = row.cells[column];
	if (typeof cell === "number" && Number.isFinite(cell)) return cell;
	throw new UnreadableCell(column, row.sheetRow);
}

/**
 * a date cell as yyyy-mm-dd, the shape every date column in this product stores and orders by.
 * the reader materialises each excel serial at midnight utc and manila is utc+8, so the manila
 * calendar day of that instant is the day the cell was written — wherever the admin's clock is set.
 */
export function day(row: DataRow, column: string): string {
	const cell = row.cells[column];
	if (cell instanceof Date && !Number.isNaN(cell.getTime()))
		return manilaDate(cell);
	throw new UnreadableCell(column, row.sheetRow);
}

/** a date column prism leaves empty for the ordinary case — an agent still appointed */
export function dayOrNull(row: DataRow, column: string): string | null {
	return row.cells[column] === null ? null : day(row, column);
}

/** each data row through `read`, or the first cell that stopped it */
export function mapRows<T>(
	rows: DataRow[],
	read: (row: DataRow) => T,
): { ok: true; rows: T[] } | ReadFailure {
	try {
		return { ok: true, rows: rows.map(read) };
	} catch (error) {
		if (error instanceof UnreadableCell) {
			return {
				ok: false,
				reason: "unreadable-cell",
				column: error.column,
				sheetRow: error.sheetRow,
			};
		}
		throw error;
	}
}

const REPORTS = Object.keys(HEADINGS) as ReportType[];

/**
 * the first row carrying some report's full set of headings, and which report that is. matched on
 * the whole set rather than the first heading, which nap and policies issued both spell `AG`.
 */
function findHeadings(rows: Row[]) {
	for (const [index, row] of rows.entries()) {
		const present = new Set(row.filter((cell) => typeof cell === "string"));
		const found = REPORTS.find((report) =>
			HEADINGS[report].every((heading) => present.has(heading)),
		);
		if (found) return { index, found, headings: row };
	}
	return null;
}

/** which in-scope report a sheet's column headings belong to, or null when they are no report's */
export function reportOf(rows: Row[]): ReportType | null {
	return findHeadings(rows)?.found ?? null;
}

export function readReport(
	rows: Row[],
	expected: ReportType,
): ReportBody | ReadFailure {
	const located = findHeadings(rows);
	if (!located) return { ok: false, reason: "no-column-headers", expected };
	if (located.found !== expected) {
		return {
			ok: false,
			reason: "wrong-report",
			expected,
			found: located.found,
		};
	}
	const { index: headingRow, headings } = located;
	const coverage = parseCoverage(rows, headingRow);
	if (!coverage) return { ok: false, reason: "no-coverage-window" };
	const pullerCode = labelledValue(rows, headingRow, BLOCK_LABELS.pullerCode);
	const pullerName = labelledValue(rows, headingRow, BLOCK_LABELS.pullerName);
	const branch = labelledValue(rows, headingRow, BLOCK_LABELS.branch);
	const missing = { ok: false, reason: "no-header-block" } as const;
	if (pullerCode === null)
		return { ...missing, label: BLOCK_LABELS.pullerCode };
	if (pullerName === null)
		return { ...missing, label: BLOCK_LABELS.pullerName };
	if (branch === null) return { ...missing, label: BLOCK_LABELS.branch };
	const key = KEY_COLUMN[expected];
	const body: DataRow[] = [];
	for (const [offset, source] of rows.slice(headingRow + 1).entries()) {
		const cells: Record<string, CellValue> = {};
		headings.forEach((heading, column) => {
			if (typeof heading === "string") cells[heading] = source[column] ?? null;
		});
		if (cells[key] === null) break;
		body.push({ sheetRow: headingRow + offset + 2, cells });
	}
	return {
		ok: true,
		header: {
			coverage,
			pullerCode,
			pullerName: personName(pullerName),
			branch,
		},
		rows: body,
	};
}
