import type { AgentListRow } from "@/carrier/agent-list";
import type { ImportContext } from "@/carrier/import-context.server";
import type { NapProduct, NapRow } from "@/carrier/nap";
import type { CoverageWindow, ReportHeader } from "@/carrier/report";
import type { NewAgent, NewProduct } from "./draft";
import type { IdentifiedAs } from "./dropped-files";

/**
 * literal reader results for the panel and its logic. no sample workbook may be committed — the
 * real PRISM exports carry client and agent names — so every test builds from these instead.
 */

export const header = (coverage?: CoverageWindow): ReportHeader => ({
	pullerCode: "70180023",
	pullerName: "SANDOVAL, ALEX",
	branch: "00999 - SAMPLE BRANCH INC.",
	coverage: coverage ?? { from: "2026-01-01", to: "2026-09-15" },
});

const napRow = (over: Partial<NapRow>): NapRow => ({
	policyNumber: "10000001",
	accountType: "IS",
	contractTypeCode: "RLP",
	transactionDate: "2026-09-04",
	agentCode: "70180023",
	agentName: "LAZARO, RENATO",
	api: 60_000,
	ccCredit: 1,
	...over,
});

export function nap(
	over: {
		rows?: Array<Partial<NapRow>>;
		products?: NapProduct[];
		coverage?: CoverageWindow;
	} = {},
): IdentifiedAs<"NAP"> {
	return {
		report: "NAP",
		ok: true,
		header: header(over.coverage),
		rows: (over.rows ?? [{}]).map((row) => napRow(row)),
		products: over.products ?? [
			{ contractTypeCode: "RLP", fullName: "PRULINK ASSURANCE ACCOUNT PLUS" },
		],
	};
}

const agentListRow = (over: Partial<AgentListRow>): AgentListRow => ({
	agentName: "VILLAMOR, KARINA",
	agentCode: "70106990",
	dateAppointed: "2025-10-01",
	dateTerminated: null,
	...over,
});

export function agentList(
	over: { rows?: Array<Partial<AgentListRow>>; coverage?: CoverageWindow } = {},
): IdentifiedAs<"AGENT_LIST"> {
	return {
		report: "AGENT_LIST",
		ok: true,
		header: header(over.coverage ?? { from: "2020-11-05", to: "2026-09-15" }),
		rows: (over.rows ?? [{}]).map((row) => agentListRow(row)),
	};
}

export function issued(
	over: {
		rows?: Array<{
			policyNumber?: string;
			firstIssueDate?: string;
			modalPremium?: number;
			sumAssured?: number;
		}>;
		coverage?: CoverageWindow;
	} = {},
): IdentifiedAs<"POLICIES_ISSUED"> {
	return {
		report: "POLICIES_ISSUED",
		ok: true,
		header: header(over.coverage),
		rows: (over.rows ?? [{}]).map((row) => ({
			kept: {
				policyNumber: row.policyNumber ?? "10000001",
				modalPremium: row.modalPremium ?? 1500,
				sumAssured: row.sumAssured ?? 500_000,
			},
			neverSent: {
				policyNumber: row.policyNumber ?? "10000001",
				firstIssueDate: row.firstIssueDate ?? "2026-09-04",
			},
		})),
	};
}

/** an empty unit: every code a file names is new until the case under test says the app holds it */
export const context = (over: Partial<ImportContext> = {}): ImportContext => ({
	agentCodes: [],
	planCodes: [],
	newestPull: {},
	lastUploaded: {},
	...over,
});

/** a code the roster has no row for, as the agent list names it: appointed, never terminated */
export const newAgent = (over: Partial<NewAgent> = {}): NewAgent => ({
	agentCode: "70106990",
	name: "VILLAMOR, KARINA",
	from: "AGENT_LIST",
	service: { dateAppointed: "2026-03-03", dateTerminated: null },
	...over,
});

/** a contract type code the catalogue has no plan for, with the rows this pull sells it on */
export const newProduct = (over: Partial<NewProduct> = {}): NewProduct => ({
	contractTypeCode: "RLX",
	fullName: "PRULINK ELITE",
	rowsInPull: 11,
	...over,
});

/** the workbook a staged read came off, as the draft keeps it: name and size and nothing else */
export const file = (name = "NAP.xlsx", size = 48_000) => ({ name, size });
