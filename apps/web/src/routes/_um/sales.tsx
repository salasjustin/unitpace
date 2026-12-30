import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { AgentFilter } from "@/components/um/agent-filter";
import { SalesActivityScreen } from "@/components/um/sales-activity-screen";
import { getSalesPage } from "@/home/activities.functions";
import { screenTitle } from "../-page-title";
import { unitProductionSearch } from "./-search";

// the funnel and client mix narrow to the agent the filter names; the agent table stays the unit's,
// their row marked
export const Route = createFileRoute("/_um/sales")({
	head: () => ({ meta: [{ title: screenTitle("sales") }] }),
	validateSearch: unitProductionSearch,
	search: { middlewares: [stripSearchParams({ scope: "month" })] },
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => getSalesPage({ data: deps }),
	component: SalesPage,
});

function SalesPage() {
	const page = Route.useLoaderData();
	const { scope } = Route.useSearch();
	const navigate = Route.useNavigate();
	// a code the unit never carried was read as the whole unit, so it goes from the address
	const agent = page.agent ?? undefined;

	return (
		<section className="flex flex-col gap-4">
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Sales</h1>
			<SalesActivityScreen
				agentName={
					page.choices.find((choice) => choice.agentCode === agent)?.name
				}
				filter={
					<AgentFilter
						choices={page.choices}
						onChange={(code) =>
							navigate({
								search: (prev) => ({ ...prev, agent: code ?? undefined }),
							})
						}
						value={page.agent}
					/>
				}
				markedAgentCode={agent}
				period={{
					scope,
					onPeriodChange: (choice) =>
						navigate({ search: agent ? { ...choice, agent } : choice }),
				}}
				sales={page}
			/>
		</section>
	);
}
