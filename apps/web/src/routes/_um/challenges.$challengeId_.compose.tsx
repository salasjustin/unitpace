import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getComposedCatalogue } from "@/activity/compose-catalogue.functions";
import { getOccupationSweep } from "@/activity/occupation-sweep.functions";
import { getChallenge } from "@/challenge/compose-challenge.functions";
import { ChallengeComposer } from "@/components/challenge/challenge-composer";
import { Button } from "@/components/ui/button";
import { manilaDate } from "@/lib/manila-day";
import { unitAlphabet } from "@/team/helper-choices";
import { getUnitTeam } from "@/team/team.functions";
import { screenTitle } from "../-page-title";
import { useChallengeActions } from "./-challenge-actions";
import { NoChallenge } from "./-no-challenge";

// un-nested from the challenge page (the trailing underscore), so neither route becomes a layout
// waiting on an outlet
export const Route = createFileRoute("/_um/challenges/$challengeId_/compose")({
	head: () => ({ meta: [{ title: screenTitle("challenges") }] }),
	// the catalogue is what a row can pay for, the unit is who the members list offers, and the
	// sweep's list is the occupations a client-step row can narrow to
	loader: async ({ params }) => {
		const [challenge, catalogue, team, sweep] = await Promise.all([
			getChallenge({ data: { challengeId: params.challengeId } }),
			getComposedCatalogue(),
			getUnitTeam(),
			getOccupationSweep(),
		]);
		if (challenge === null) throw notFound();
		return {
			challenge,
			catalogue,
			candidates: unitAlphabet(team),
			occupations: sweep.list,
			// read beside the challenge, so a start that has begun locks against the same day
			today: manilaDate(),
		};
	},
	notFoundComponent: NoChallenge,
	component: ComposeScreen,
});

function ComposeScreen() {
	const { challenge, catalogue, candidates, occupations, today } =
		Route.useLoaderData();
	const actions = useChallengeActions(challenge.id);
	const toChallenge = {
		to: "/challenges/$challengeId",
		params: { challengeId: challenge.id },
	} as const;
	return (
		<ChallengeComposer
			{...actions}
			backLink={<Link {...toChallenge}>{challenge.title}</Link>}
			candidates={candidates}
			catalogue={catalogue}
			challenge={challenge}
			doneLink={
				<Button asChild className="h-10 px-4.5 no-underline">
					<Link {...toChallenge}>Done</Link>
				</Button>
			}
			occupations={occupations}
			today={today}
		/>
	);
}
