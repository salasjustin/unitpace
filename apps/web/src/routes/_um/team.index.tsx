import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { mayManage } from "@/auth/seat-rules";
import {
	closeTeamSeat,
	inviteSeat,
	resendSeatInvite,
} from "@/auth/seats.functions";
import { AgentSignInCard } from "@/components/team/agent-sign-in-card";
import {
	InviteAgentDialog,
	type InvitePrefill,
	type InviteValues,
} from "@/components/team/invite-agent-dialog";
import { Button } from "@/components/ui/button";
import { TeamTable } from "@/components/um/team-table";
import { manilaDate } from "@/lib/manila-day";
import { nextSort } from "@/team/members";
import { getUnitTeam } from "@/team/team.functions";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";
import { useSetInactive } from "./-inactive-actions";
import { teamSearch } from "./-search";

export const Route = createFileRoute("/_um/team/")({
	head: () => ({ meta: [{ title: screenTitle("team") }] }),
	validateSearch: teamSearch,
	loader: () => getUnitTeam(),
	component: TeamPage,
});

const inviteRoles = ["agent", "admin"] as const;

type Invited = {
	seatId: string;
	name: string;
	email: string;
	invitedOn: string;
	unsent: boolean;
};

function TeamPage() {
	const team = Route.useLoaderData();
	const { seat } = Route.useRouteContext();
	const navigate = Route.useNavigate();
	const search = Route.useSearch();
	const router = useRouter();
	// the column off the url; a direction with no column is the default order
	const sort = search.sort
		? { key: search.sort, direction: search.dir ?? "asc" }
		: null;
	const setInactive = useSetInactive();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the dialog as a refusal the um can only stare at
	const invite = useServerFn(inviteSeat);
	const resendInvite = useServerFn(resendSeatInvite);
	const closeSeat = useServerFn(closeTeamSeat);
	const [inviting, setInviting] = useState(false);
	// the form is seeded off the row the press was on; the search row's Invite clears it back to blank
	const [prefill, setPrefill] = useState<InvitePrefill | undefined>(undefined);
	const [invited, setInvited] = useState<Invited | null>(null);
	const today = manilaDate();

	const onInvite = async (values: InviteValues) => {
		const outcome = await whileSignedIn(invite({ data: values }));
		// email_failed still saved the seat, so it gets its card and a resend
		if (outcome.ok || outcome.reason === "email_failed") {
			setInvited({
				seatId: outcome.seatId,
				name: values.name,
				email: values.email,
				invitedOn: today,
				unsent: !outcome.ok,
			});
			// the new seat is a row on the table, which the loader read before it existed
			await router.invalidate();
		}
		return outcome;
	};

	return (
		<div className="flex flex-col gap-6">
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Team</h1>
			<InviteAgentDialog
				open={inviting}
				onOpenChange={setInviting}
				today={today}
				prefill={prefill}
				roles={inviteRoles.filter((role) => mayManage(seat.role, role))}
				onInvite={onInvite}
			/>
			{/* the card carries the resend for an invite whose email failed; the table has no room for one */}
			{invited ? (
				<AgentSignInCard
					agentName={invited.name}
					className="max-w-(--field-w)"
					status="invited"
					email={invited.email}
					invitedOn={invited.invitedOn}
					unsent={invited.unsent}
					onClose={async () => {
						const outcome = await whileSignedIn(
							closeSeat({ data: { seatId: invited.seatId } }),
						);
						// the seat the card was about no longer signs in: the table carries it from here
						if (outcome.ok) {
							setInvited(null);
							await router.invalidate();
						}
						return outcome;
					}}
					onResend={async () => {
						const outcome = await whileSignedIn(
							resendInvite({ data: { seatId: invited.seatId } }),
						);
						if (outcome.ok) setInvited({ ...invited, unsent: false });
						return outcome;
					}}
				/>
			) : null}
			<TeamTable
				team={team}
				today={today}
				action={
					<Button
						className="h-9 px-3.5"
						onClick={() => {
							setPrefill(undefined);
							setInviting(true);
						}}
					>
						Invite
					</Button>
				}
				onInviteAgent={(member) => {
					// `joined` is the carrier's appointment date: sent back as it is, the invite leaves it alone
					setPrefill({
						name: member.name,
						agentCode: member.agentCode,
						appointmentDate: member.joined,
					});
					setInviting(true);
				}}
				onOpenAgent={(agentCode) =>
					navigate({ to: "/team/$agentCode", params: { agentCode } })
				}
				onSetInactive={setInactive}
				onSort={(key) => {
					const next = nextSort(sort, key);
					void navigate({
						search: (prev) => ({
							...prev,
							sort: next?.key,
							dir: next?.direction,
						}),
						replace: true,
					});
				}}
				sort={sort}
			/>
		</div>
	);
}
