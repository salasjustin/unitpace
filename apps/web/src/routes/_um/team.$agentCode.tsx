import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { closeTeamSeat, resendSeatInvite } from "@/auth/seats.functions";
import { getAgentPromotion } from "@/carrier/promotion.functions";
import { addMemberToChallenge } from "@/challenge/compose-challenge.functions";
import {
	AgentDetailView,
	type AgentScreen,
	type LinkProps,
} from "@/components/um/agent-detail";
import { RosterOnlyAgent } from "@/components/um/roster-only-agent";
import { manilaDate } from "@/lib/manila-day";
import { getAgentDetail, setReportsTo } from "@/team/agent-detail.functions";
import { parentOf } from "@/team/members";
import { getUnitTeam } from "@/team/team.functions";
import { uplineChoices } from "@/team/upline-choices";
import { pageTitle, screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";
import { useSetInactive } from "./-inactive-actions";

export const Route = createFileRoute("/_um/team/$agentCode")({
	// the whole unit rides along: the *Reports to* picker chooses from everyone on the team table.
	// a seatless agent uses none of it — picker or gates — and all stay in the batch
	// anyway: which branch draws is the detail read's own answer, so splitting on it costs a
	// second round trip
	loader: async ({ params }) => {
		const data = { agentCode: params.agentCode };
		const [detail, team, promotion] = await Promise.all([
			getAgentDetail({ data }),
			getUnitTeam(),
			getAgentPromotion({ data }),
		]);
		return { detail, team, promotion };
	},
	// after the loader, or its return type is still being inferred and loaderData reads as never.
	// head runs before the loader settles, and a code matching nobody has no name to carry, so
	// both fall back to the list this screen was opened from
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData?.detail
					? pageTitle(loaderData.detail.member.name)
					: screenTitle("team"),
			},
		],
	}),
	component: AgentDetailPage,
});

function AgentDetailPage() {
	const { detail, team, promotion } = Route.useLoaderData();
	const { agentCode } = Route.useParams();
	const navigate = Route.useNavigate();
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the view as a move that simply failed
	const move = useServerFn(setReportsTo);
	const resendInvite = useServerFn(resendSeatInvite);
	const closeSeat = useServerFn(closeTeamSeat);
	const addToChallenge = useServerFn(addMemberToChallenge);
	const setInactiveTag = useSetInactive();
	const today = manilaDate();
	const openAgent = (code: string) =>
		navigate({ to: "/team/$agentCode", params: { agentCode: code } });

	if (detail === null)
		return (
			<section className="flex flex-col gap-4">
				<h1 className="font-display text-h2">Not on the team</h1>
				<p className="text-ui text-muted-foreground">
					No agent here carries the code {agentCode}.
				</p>
				<Link className="text-ui underline" to="/team">
					Back to Team
				</Link>
			</section>
		);

	if (detail.kind === "no_seat")
		return (
			<RosterOnlyAgent
				backLink={<Link to="/team">Team</Link>}
				inactiveUpline={parentOf(team, agentCode)}
				line={detail}
				onOpenAgent={openAgent}
				onSetInactive={setInactiveTag}
				today={today}
			/>
		);

	return (
		<AgentDetailView
			backLink={<Link to="/team">Team</Link>}
			challengeLink={(challengeId, props) => (
				<Link
					params={{ challengeId }}
					to="/challenges/$challengeId"
					{...props}
				/>
			)}
			challenges={detail.challenges}
			detail={detail}
			joinable={detail.joinable}
			onAddToChallenge={async (challengeId) => {
				const outcome = await whileSignedIn(
					addToChallenge({ data: { challengeId, agentCode } }),
				);
				// either answer changes the chooser: a join moves the challenge to the agent's own list,
				// and a refusal is a challenge that ended or an agent who left, which the next read drops
				await router.invalidate();
				return outcome.ok ? { ok: true } : { ok: false, reason: "gone" };
			}}
			promotion={promotion}
			screenLink={(screen, props) => screenLink(screen, agentCode, props)}
			startChallengeLink={(props) => <Link to="/challenges" {...props} />}
			today={today}
			uplineChoices={uplineChoices(team.directs)}
			inactiveUpline={parentOf(team, agentCode)}
			onSetInactive={setInactiveTag}
			onCloseSeat={async () => {
				const outcome = await whileSignedIn(
					closeSeat({ data: { seatId: detail.member.id } }),
				);
				// the seat's own card says closed, and the row it came from reads the same status
				if (outcome.ok) await router.invalidate();
				return outcome;
			}}
			onMove={async (reportsTo) => {
				const outcome = await whileSignedIn(
					move({ data: { agentCode, reportsTo } }),
				);
				// the edge moved under the screen: the upline it names is the loader's, not the picker's
				if (outcome.ok) await router.invalidate();
				return outcome;
			}}
			onOpenAgent={openAgent}
			onResendInvite={() =>
				whileSignedIn(resendInvite({ data: { seatId: detail.member.id } }))
			}
		/>
	);
}

/** one of the unit's four screens, narrowed to this agent */
function screenLink(screen: AgentScreen, agent: string, props: LinkProps) {
	switch (screen) {
		case "production":
			return <Link search={{ agent }} to="/" {...props} />;
		case "sales":
			return <Link search={{ agent }} to="/sales" {...props} />;
		case "recruitment":
			return <Link search={{ agent }} to="/recruitment" {...props} />;
		case "activities":
			return <Link search={{ agent }} to="/activities" {...props} />;
	}
}
