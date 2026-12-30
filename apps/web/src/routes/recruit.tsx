import { createFileRoute, useRouter } from "@tanstack/react-router";
import { authClient } from "@/auth/client";
import { enterRecruitArea } from "@/auth/guards";
import { SIGN_IN_PATH } from "@/auth/paths";
import { getSignedInRecruit } from "@/auth/recruits.functions";
import { getSignedInSeat } from "@/auth/seats.functions";
import { AuthPage } from "@/components/auth/auth-page";
import { RecruitStatus } from "@/components/recruit/recruit-status";
import { getMyJourney } from "@/recruit/my-journey.functions";
import { pageTitle } from "./-page-title";
import { unit } from "./-seat-shell";

export const Route = createFileRoute("/recruit")({
	beforeLoad: async () =>
		enterRecruitArea(await getSignedInRecruit(), getSignedInSeat),
	head: () => ({ meta: [{ title: pageTitle("Where you are") }] }),
	loader: () => getMyJourney(),
	component: RecruitHome,
});

function RecruitHome() {
	const journey = Route.useLoaderData();
	const router = useRouter();

	const onSignOut = async () => {
		await authClient.signOut();
		await router.navigate({ to: SIGN_IN_PATH });
	};

	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
			<RecruitStatus journey={journey} onSignOut={onSignOut} />
		</AuthPage>
	);
}
