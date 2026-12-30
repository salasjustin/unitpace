import * as z from "zod";
import type { AgentListRow } from "./agent-list";
import type { NapProduct, NapRow } from "./nap";
import type { PolicyIssuedKept } from "./policies-issued";
import type { ReportHeader } from "./report";

/**
 * what the browser may send. every object is strict, so a column the parser drops is refused
 * rather than stripped in silence: client name and the rest of §Minimum data's dropped list have
 * no representation here, and a parser that starts sending one fails at the boundary
 */

/** a manila calendar day, the shape every date column stores and orders by */
const day = z.iso.date();

const code = z.string().trim().min(1);

/** peso or a case count; negative is ordinary — a reversal is a row with the sign flipped */
const amount = z.number().finite();

const coverage = z.strictObject({ from: day, to: day });

/** the five-line header block, kept on the snapshot */
const reportHeaderInput = z.strictObject({
	pullerCode: code,
	pullerName: code,
	branch: code,
	coverage,
}) satisfies z.ZodType<ReportHeader>;

const napRowInput = z.strictObject({
	policyNumber: code,
	accountType: code,
	contractTypeCode: code,
	transactionDate: day,
	agentCode: code,
	agentName: code,
	api: amount,
	ccCredit: z.int(),
}) satisfies z.ZodType<NapRow>;

const napProductInput = z.strictObject({
	contractTypeCode: code,
	fullName: code,
}) satisfies z.ZodType<NapProduct>;

/** one NAP upload: the header, its kept rows, and the code-to-name pairs that seed Plans */
export const napImportInput = z.strictObject({
	header: reportHeaderInput,
	rows: z.array(napRowInput),
	products: z.array(napProductInput),
});

export type NapImportPayload = z.infer<typeof napImportInput>;

const policyIssuedInput = z.strictObject({
	policyNumber: code,
	modalPremium: amount,
	sumAssured: amount,
}) satisfies z.ZodType<PolicyIssuedKept>;

/**
 * one Policies Issued upload. the cross-check's half — policy number and first issue date — is
 * read in the browser and never sent, so it has no schema here (spec/import.md §Cross-check on NAP)
 */
export const policiesIssuedImportInput = z.strictObject({
	header: reportHeaderInput,
	rows: z.array(policyIssuedInput),
});

export type PoliciesIssuedImportPayload = z.infer<
	typeof policiesIssuedImportInput
>;

/** the name rides along because the parser keeps it; the app's roster owns display names, so
 * nothing stores it. an empty `Date Terminated` is the ordinary case, not a missing cell */
const agentListRowInput = z.strictObject({
	agentName: code,
	agentCode: code,
	dateAppointed: day,
	dateTerminated: day.nullable(),
}) satisfies z.ZodType<AgentListRow>;

/** one Agent List upload. an empty window returns no rows at all, which is a pull that changes
 * nothing rather than a unit with no agents (spec/import.md §AGENT LIST) */
export const agentListImportInput = z.strictObject({
	header: reportHeaderInput,
	rows: z.array(agentListRowInput),
});

export type AgentListImportPayload = z.infer<typeof agentListImportInput>;

/** one new code the draft names, under the name the file that named it spells */
const chosenAgentInput = z.strictObject({ agentCode: code, name: code });

export type ChosenAgent = z.infer<typeof chosenAgentInput>;

/**
 * the new agents and plans the draft names, sent before the files she staged. no file rides along:
 * each of the three keeps the endpoint it already has, for the reason `saveChoices` gives
 */
export const saveChoicesInput = z.strictObject({
	agents: z.array(chosenAgentInput),
	plans: z.array(napProductInput),
});

export type SaveChoicesPayload = z.infer<typeof saveChoicesInput>;
