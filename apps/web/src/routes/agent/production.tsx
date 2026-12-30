import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { AgentProduction } from "@/components/agent/agent-production";
import { getProduction } from "@/rank/production.functions";
import { unit } from "@/unit";
import { screenTitle } from "../-page-title";
import { productionSearch } from "./-search";

export const Route = createFileRoute("/agent/production")({
	head: () => ({ meta: [{ title: screenTitle("production") }] }),
	validateSearch: productionSearch,
	loaderDeps: ({ search }) => search,
	// two windows on one screen: the period the url's scope names carries what was issued, the rank
	// and the board; the gates read the trailing year pru promotes against. one call, each its own
	// read inside it
	loader: async ({ deps }) => {
		const { carrier, promotion, rank, leaderboard } = await getProduction({
			data: deps,
		});
		return {
			sales: carrier,
			promotion,
			rank,
			leaderboard,
		};
	},
	component: AgentProductionPage,
});

const agentArea = getRouteApi("/agent");

function AgentProductionPage() {
	const { scope } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { view } = agentArea.useLoaderData();
	// bound before the spread: inline, the props' type flows into the hook's `TSelected` and any shape passes
	const production = Route.useLoaderData();
	return (
		<AgentProduction
			{...production}
			leadsTeam={view === "leader"}
			onPeriodChange={(choice) => navigate({ search: choice })}
			scope={scope}
			unitName={unit.name}
		/>
	);
}
