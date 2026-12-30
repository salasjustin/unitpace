import type {
	AgentListImportResult,
	ChoicesSaved,
	NapImportResult,
	PoliciesIssuedImportResult,
} from "@/carrier/import.server";
import type { ImportContext } from "@/carrier/import-context.server";
import type {
	AgentListImportPayload,
	NapImportPayload,
	PoliciesIssuedImportPayload,
	SaveChoicesPayload,
} from "@/carrier/import-inputs";
import { chosen, type Draft, stagedReads } from "./draft";
import {
	agentListPayload,
	napPayload,
	policiesIssuedPayload,
} from "./dropped-files";
import type { ImportOutcome } from "./import-outcome";

/** what the screen can ask a worker to do, so the sequence is testable without a server */
export interface SaveCalls {
	saveChoices: (data: SaveChoicesPayload) => Promise<ChoicesSaved>;
	importNap: (data: NapImportPayload) => Promise<NapImportResult>;
	importAgentList: (
		data: AgentListImportPayload,
	) => Promise<AgentListImportResult>;
	importPoliciesIssued: (
		data: PoliciesIssuedImportPayload,
	) => Promise<PoliciesIssuedImportResult>;
}

export interface SaveRun {
	/** null when the files name nothing the app lacks, so no choices call was made */
	choices: ChoicesSaved | null;
	outcomes: ImportOutcome[];
	/** every step answered — the draft has nothing left to re-send and may be cleared */
	complete: boolean;
}

/**
 * one press of Save, start to finish: the agents and plans the files name, then the files she
 * staged, each awaited before the next. nothing here touches react or the network — the calls are
 * handed in.
 */
export async function runSave(
	draft: Draft,
	context: ImportContext,
	calls: SaveCalls,
): Promise<SaveRun> {
	const choices = chosen(draft, context);
	let saved: ChoicesSaved | null = null;
	if (choices.agents.length > 0 || choices.plans.length > 0) {
		try {
			// before any import: a nap row selling a plan the catalogue does not hold is refused, and
			// an agent code with no roster row comes back as an unknown code. both exist to be
			// answered first
			saved = await calls.saveChoices(choices);
		} catch {
			// the codes the files would be refused for are exactly the ones this call was going to
			// add, so nothing is sent — and with nothing sent there is no report to name an `unsent`
			// outcome after
			return { choices: null, outcomes: [], complete: false };
		}
	}

	const outcomes: ImportOutcome[] = [];
	let complete = true;
	for (const read of stagedReads(draft)) {
		try {
			switch (read.report) {
				case "NAP":
					outcomes.push({
						kind: "nap",
						result: await calls.importNap(napPayload(read)),
					});
					break;
				case "AGENT_LIST":
					outcomes.push({
						kind: "agent-list",
						result: await calls.importAgentList(agentListPayload(read)),
					});
					break;
				case "POLICIES_ISSUED":
					outcomes.push({
						kind: "policies-issued",
						result: await calls.importPoliciesIssued(
							policiesIssuedPayload(read),
						),
					});
					break;
			}
		} catch {
			// one unreachable call is not a reason to drop the other two, and every endpoint is
			// re-runnable. a step that *returns* a refusal is a result, not a throw, and renders as
			// itself
			outcomes.push({ kind: "unsent", report: read.report });
			complete = false;
		}
	}
	return { choices: saved, outcomes, complete };
}
