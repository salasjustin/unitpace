import { readSheet } from "read-excel-file/browser";

export type CellValue = string | number | Date | null;
export type Row = CellValue[];

/**
 * a prism `.xlsx` as its first sheet's rows, and nothing else. the only module that touches
 * read-excel-file: every other module here takes `Row[]`, so the parser is exercised from literal
 * rows and no sample workbook — which carries real client and agent names — is ever committed.
 */
export async function readWorkbook(file: File | Blob): Promise<Row[]> {
	// the shipped CellValue types a date cell as `typeof Date`, the constructor, not a Date instance
	return (await readSheet(file)) as unknown as Row[];
}
