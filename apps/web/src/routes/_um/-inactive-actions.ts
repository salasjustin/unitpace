import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import type { SetInactive } from "@/components/um/mark-inactive";
import { setAgentInactive } from "@/team/agent-detail.functions";
import { whileSignedIn } from "../-signed-in";

/**
 * *Mark inactive* and *Mark active*, from the team table and an agent's page alike, so both word a
 * refusal the same way. the tag moves the agent between the team and the Inactive list: the
 * loader's read carries it
 */
export function useSetInactive(): SetInactive {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the dialog as a refusal the um can only stare at
	const setInactive = useServerFn(setAgentInactive);
	return async (member, inactive) => {
		const outcome = await whileSignedIn(
			setInactive({ data: { agentCode: member.agentCode, inactive } }),
		);
		if (outcome.ok) {
			await router.invalidate();
			return null;
		}
		return outcome.reason === "delisted_agent"
			? "That agent has left the unit."
			: "That agent is no longer on the team.";
	};
}
