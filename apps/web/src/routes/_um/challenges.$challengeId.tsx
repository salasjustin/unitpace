import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getOccupationSweep } from "@/activity/occupation-sweep.functions";
import {
	getChallenge,
	getRowClientCounts,
} from "@/challenge/compose-challenge.functions";
import { ChallengePage } from "@/components/challenge/challenge-page";
import { manilaDate } from "@/lib/manila-day";
import { screenTitle } from "../-page-title";
import { useDeleteChallenge } from "./-challenge-actions";
import { NoChallenge } from "./-no-challenge";

export const Route = createFileRoute("/_um/challenges/$challengeId")({
	head: () => ({ meta: [{ title: screenTitle("challenges") }] }),
	loader: async ({ params }) => {
		const data = { challengeId: params.challengeId };
		const challenge = await getChallenge({ data });
		if (challenge === null) throw notFound();
		// a second trip only where a row reads client history: most pay for any client. the sweep's
		// list names the occupation such a row narrows to
		const [clientCounts, occupations] = challenge.rows.some(
			(row) => row.client !== null,
		)
			? await Promise.all([
					getRowClientCounts({ data }),
					getOccupationSweep().then((sweep) => sweep.list),
				])
			: [[], []];
		return { challenge, clientCounts, occupations };
	},
	notFoundComponent: NoChallenge,
	component: ChallengeScreen,
});

function ChallengeScreen() {
	const { challenge, clientCounts, occupations } = Route.useLoaderData();
	const onDelete = useDeleteChallenge(challenge.id);
	return (
		<ChallengePage
			backLink={<Link to="/challenges">Challenges</Link>}
			challenge={challenge}
			clientCounts={clientCounts}
			editLink={({ className, children }) => (
				<Link
					className={className}
					params={{ challengeId: challenge.id }}
					to="/challenges/$challengeId/compose"
				>
					{children}
				</Link>
			)}
			occupations={occupations}
			onDelete={onDelete}
			today={manilaDate()}
		/>
	);
}
