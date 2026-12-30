import { createFileRoute, Outlet } from "@tanstack/react-router";
import { enterArea } from "@/auth/guards";
import { getSignedInSeat } from "@/auth/seats.functions";
import type { RoleView } from "@/components/app-shell/nav";
import { getAgentArea } from "@/team/my-team.functions";
import { SeatShell } from "../-seat-shell";

export const Route = createFileRoute("/agent")({
	beforeLoad: async () => enterArea("agent", await getSignedInSeat()),
	loader: async () => {
		const { leadsTeam } = await getAgentArea();
		const view: RoleView = leadsTeam ? "leader" : "agent";
		return { view };
	},
	// who reports to this seat changes only when the um edits the tree, never from anything the seat
	// does here, so re-reading it on every step through the area would buy nothing
	staleTime: 60_000,
	component: Layout,
});

function Layout() {
	const { seat } = Route.useRouteContext();
	const { view } = Route.useLoaderData();
	return (
		<SeatShell seat={seat} view={view}>
			<Outlet />
		</SeatShell>
	);
}
