import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import {
	importAgentList,
	importNap,
	importPoliciesIssued,
	saveChoices,
} from "./import.server";
import {
	agentListImportInput,
	napImportInput,
	policiesIssuedImportInput,
	saveChoicesInput,
} from "./import-inputs";

/** the um's NAP upload on Update, parsed in her browser and sent as the columns it may keep */
export const importNapPull = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(napImportInput)
	.handler(({ data, context }) =>
		importNap(getDb(), data, context.seat.id, new Date()),
	);

/** the same upload's second file: sum assured and modal premium, and nothing else */
export const importPoliciesIssuedPull = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(policiesIssuedImportInput)
	.handler(({ data, context }) =>
		importPoliciesIssued(getDb(), data, context.seat.id, new Date()),
	);

/** the same upload's third file: appointment and termination dates for the seats it names */
export const importAgentListPull = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(agentListImportInput)
	.handler(({ data, context }) =>
		importAgentList(getDb(), data, context.seat.id, new Date()),
	);

/** the draft's new agents and plans, sent before the files so every import below already sees them */
export const saveImportChoices = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(saveChoicesInput)
	.handler(({ data }) => saveChoices(getDb(), data));
