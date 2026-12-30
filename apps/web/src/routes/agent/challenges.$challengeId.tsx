import { createFileRoute, notFound } from "@tanstack/react-router";
import { getMyChallenge } from "@/agent/agent.functions";
import { AgentChallengePage } from "@/components/agent/agent-challenge-page";
import { screenTitle } from "../-page-title";

export const Route = createFileRoute("/agent/challenges/$challengeId")({
	head: () => ({ meta: [{ title: screenTitle("challenges") }] }),
	loader: async ({ params, context }) => {
		const challenge = await getMyChallenge({
			data: { challengeId: params.challengeId },
		});
		const viewer = context.seat.agentCode;
		// the read is the member's own and today's, so one they are not in, one not running and an
		// unknown id are one answer. it answers a seat with no agent code the same way; the second
		// test only carries that to the type
		if (challenge === null || viewer === null) throw notFound();
		return { challenge, viewer };
	},
	component: AgentChallengeRoute,
});

function AgentChallengeRoute() {
	const { challenge, viewer } = Route.useLoaderData();
	return <AgentChallengePage agentCode={viewer} challenge={challenge} />;
}
