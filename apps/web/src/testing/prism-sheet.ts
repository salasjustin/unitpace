import type { Row } from "@/carrier/read-workbook";

/**
 * a prism export's sheet, in the layout all three reports share: title, coverage window, a blank,
 * the three-line header block, another blank, the column headings, the data, two blanks, the
 * copyright footer (spec/import.md §What the sheet holds). invented values throughout — no cell of
 * a real pull may enter the repo.
 */
export function prismSheet({
	title,
	coverage = "November 5, 2020 to September 18, 2026",
	headings,
	rows,
	footer = true,
}: {
	title: string;
	coverage?: string | null;
	headings: readonly string[];
	rows: readonly Row[];
	footer?: boolean;
}): Row[] {
	const pad = (cells: Row): Row => [
		...cells,
		...Array<null>(Math.max(0, headings.length - cells.length)).fill(null),
	];
	return [
		pad([title]),
		pad(coverage === null ? [] : [coverage]),
		pad([]),
		pad(["Agent Code:", "70100001"]),
		pad(["Agent Name:", "REYES, MARIA CLARA"]),
		pad(["Branch:", "00999 - SAMPLE BRANCH INC."]),
		pad([]),
		pad([...headings]),
		...rows.map(pad),
		...(footer
			? [
					pad([]),
					pad([]),
					pad(["Note:", "The Disclaimer and Copyright provisions ..."]),
				]
			: []),
	];
}

export const NAP_HEADINGS = [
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
] as const;

export const AGENT_LIST_HEADINGS = [
	"Agent Name",
	"Agent Code",
	"Birthday",
	"Date Appointed",
	"Date Terminated",
	"Contacts",
] as const;

export const POLICIES_ISSUED_HEADINGS = [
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
] as const;
