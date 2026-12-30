import { personName } from "./person-name";
import type { Row } from "./read-workbook";
import {
	day,
	dayOrNull,
	mapRows,
	type ReadFailure,
	type ReportHeader,
	readReport,
	text,
} from "./report";

/**
 * an agent list row's kept columns — spec/import.md §Minimum data. birthday and contacts are
 * dropped in the browser. the roster itself lives in the app; this only enriches its dates
 */
export interface AgentListRow {
	agentName: string;
	agentCode: string;
	dateAppointed: string;
	/** null while the agent is still appointed */
	dateTerminated: string | null;
}

export type AgentListRead =
	| { ok: true; header: ReportHeader; rows: AgentListRow[] }
	| ReadFailure;

export function readAgentList(rows: Row[]): AgentListRead {
	const report = readReport(rows, "AGENT_LIST");
	if (!report.ok) return report;
	const kept = mapRows(report.rows, (row) => ({
		agentName: personName(text(row, "Agent Name")),
		agentCode: text(row, "Agent Code"),
		dateAppointed: day(row, "Date Appointed"),
		dateTerminated: dayOrNull(row, "Date Terminated"),
	}));
	if (!kept.ok) return kept;
	return { ok: true, header: report.header, rows: kept.rows };
}
