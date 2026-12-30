import { createFileRoute, notFound } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/auth-page";
import { JoinLanding } from "@/components/recruit/join-landing";
import { invitationInput } from "@/recruit/invitation-inputs";
import { joinSearch } from "@/recruit/join-link";
import { getInvitation } from "@/recruit/recruit.functions";
import { unit } from "@/unit";
import { signUpFromLanding } from "./-join-actions";
import { pageTitle } from "./-page-title";

/** an agent's join link: public, and the sign-up form's page as well as the invitation's */
export const Route = createFileRoute("/join/$token")({
	validateSearch: joinSearch,
	head: () => ({ meta: [{ title: pageTitle("You’re invited") }] }),
	loader: async ({ params }) => {
		// a malformed token, an old agent-code link among them, is the same not found as an unknown
		// one — the endpoint's validator would throw it to the error boundary instead
		const asked = invitationInput.safeParse({ token: params.token });
		if (!asked.success) throw notFound();
		const invitation = await getInvitation({ data: asked.data });
		// an unknown token and a closed seat's are one answer, so the link tells a stranger nothing
		if (!invitation) throw notFound();
		return invitation;
	},
	component: JoinPage,
});

function JoinPage() {
	const { inviterName, unitName } = Route.useLoaderData();
	const { token } = Route.useParams();
	const { via } = Route.useSearch();
	return (
		<AuthPage unitName={unitName} unitMarkSrc={unit.markSrc}>
			<JoinLanding
				inviterName={inviterName}
				onSignUp={(fields) => signUpFromLanding({ token, via }, fields)}
				unitName={unitName}
			/>
		</AuthPage>
	);
}
