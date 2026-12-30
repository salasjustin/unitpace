import { createFileRoute } from "@tanstack/react-router";
import { manilaDate } from "@/lib/manila-day";
import { getMyTeam } from "@/team/my-team.functions";
import { screenTitle } from "../-page-title";
import { MyTeamPage } from "./-my-team-page";

export const Route = createFileRoute("/agent/my-team")({
	head: () => ({ meta: [{ title: screenTitle("my-team") }] }),
	loader: () => getMyTeam(),
	component: MyTeamRoute,
});

function MyTeamRoute() {
	// bound before the prop: inline, the prop's type flows into the hook's `TSelected` and any shape passes
	const team = Route.useLoaderData();
	return <MyTeamPage team={team} today={manilaDate()} />;
}
