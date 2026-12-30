import { type AgentListRead, readAgentList } from "./agent-list";
import { type NapRead, readNap } from "./nap";
import { type PoliciesIssuedRead, readPoliciesIssued } from "./policies-issued";
import type { Row } from "./read-workbook";
import { type ReadFailure, reportOf } from "./report";

/** a reader's successful half, which is the branch each of them tags with `ok: true` */
type Parsed<Read> = Extract<Read, { ok: true }>;

/**
 * a sheet named by its column headings, carrying that reader's own result. `ok` tells success from
 * failure and `report` then picks the reader, so a caller reaches the right row type without a cast
 */
export type Identified =
	| ({ report: "NAP" } & Parsed<NapRead>)
	| ({ report: "AGENT_LIST" } & Parsed<AgentListRead>)
	| ({ report: "POLICIES_ISSUED" } & Parsed<PoliciesIssuedRead>);

/**
 * the headings belong to no in-scope report, so there is nothing to read — the um dropped a file
 * that is not one of the three. distinct from every `ReadFailure`, which the screen tells apart:
 * this one means the um grabbed the wrong file, those mean the file is damaged
 */
export interface UnknownReport {
	ok: false;
	reason: "unknown-report";
}

export type IdentifyResult = Identified | UnknownReport | ReadFailure;

/**
 * what a sheet is and what it holds, for the update screen's drop of all three files in any order.
 * `no-column-headers` and `wrong-report` cannot come back: the reader runs against the report this
 * function already matched, off the same rows and the same matcher.
 */
export function identify(rows: Row[]): IdentifyResult {
	// each arm tags the reader's success and lets its failure through untouched. written out rather
	// than run through a helper: only the declared return type pairs a tag with the matching reader
	switch (reportOf(rows)) {
		case "NAP": {
			const read = readNap(rows);
			return read.ok ? { report: "NAP", ...read } : read;
		}
		case "AGENT_LIST": {
			const read = readAgentList(rows);
			return read.ok ? { report: "AGENT_LIST", ...read } : read;
		}
		case "POLICIES_ISSUED": {
			const read = readPoliciesIssued(rows);
			return read.ok ? { report: "POLICIES_ISSUED", ...read } : read;
		}
		case null:
			return { ok: false, reason: "unknown-report" };
	}
}
