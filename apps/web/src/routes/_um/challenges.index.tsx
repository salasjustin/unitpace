import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
	addChallenge,
	getChallenges,
	getPresets,
} from "@/challenge/compose-challenge.functions";
import { ChallengesList } from "@/components/challenge/challenges-list";
import { manilaDate } from "@/lib/manila-day";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";
import { useStartChallengeFrom } from "./-challenge-actions";

export const Route = createFileRoute("/_um/challenges/")({
	head: () => ({ meta: [{ title: screenTitle("challenges") }] }),
	// what a new challenge can start from rides along, so the modal opens with nothing to wait on
	loader: async () => {
		const [challenges, presets] = await Promise.all([
			getChallenges(),
			getPresets(),
		]);
		return { challenges, presets };
	},
	component: ChallengesPage,
});

function ChallengesPage() {
	const { challenges, presets } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const startFrom = useStartChallengeFrom();
	// through the router: once the session dies, `umRequired` answers the write with a redirect
	const create = useServerFn(addChallenge);
	return (
		<ChallengesList
			challengeLink={(challenge) => (
				<Link
					params={{ challengeId: challenge.id }}
					to="/challenges/$challengeId"
				>
					{challenge.title}
				</Link>
			)}
			challenges={challenges}
			composerLink={(challengeId, children) => (
				<Link params={{ challengeId }} to="/challenges/$challengeId/compose">
					{children}
				</Link>
			)}
			onCreate={async (values) => {
				const result = await whileSignedIn(create({ data: values }));
				// a new challenge has nothing to show yet: it goes straight to its composer
				if (result.ok) {
					await navigate({
						to: "/challenges/$challengeId/compose",
						params: { challengeId: result.id },
					});
					toast.success(`“${values.title}” created.`);
				}
				return result;
			}}
			onStartFrom={async (draft) => {
				const outcome = await startFrom(draft);
				// a start that skipped a poster line stays on the modal, over a list that must now hold it
				if (outcome.ok && outcome.skipped.length > 0) await router.invalidate();
				return outcome;
			}}
			presets={presets}
			today={manilaDate()}
		/>
	);
}
