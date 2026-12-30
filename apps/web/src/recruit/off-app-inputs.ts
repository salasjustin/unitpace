import * as z from "zod";
import { agentCodeInput } from "@/activity/activity-inputs";
import { recruitId } from "./recruit-record-inputs";

/** the cap a sign-up's own name takes, so a record added by hand holds no longer a name than one signed up */
const name = z.string().trim().min(1, "Enter their name.").max(120);

/** the agent's own: who invited them is the agent adding them */
export const addMyRecruitInput = z.object({ name });

/** the um's: the inviting agent is picked, and the write holds it to an agent still listed */
export const addUnitRecruitInput = z.object({
	name,
	invitedBy: agentCodeInput,
});

/** a signed-up recruit, and the record added by hand for the same person before they signed up */
export const linkRecruitInput = z.object({
	signUpId: recruitId,
	offAppId: recruitId,
});
