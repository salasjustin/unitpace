import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { isUmOnlyRefusal } from "@/auth/guards";
import { getRecentSales } from "@/carrier/issued-sales.functions";
import type { RecentSalesPage } from "@/carrier/issued-sales.server";
import { getPerformance } from "@/carrier/performance.functions";
import { AgentProduction } from "@/components/agent/agent-production";
import { AgentFilter } from "@/components/um/agent-filter";
import type {
	SalesTargetValues,
	SaveTargetsOutcome,
} from "@/components/um/edit-targets-dialog";
import {
	ProductionScreen,
	type ProductionScreenProps,
} from "@/components/um/production-screen";
import type { PeriodChoice } from "@/components/um/segmented-switch";
import { getUnitAgentProduction } from "@/rank/production.functions";
import { saveUnitSalesTargets } from "@/settings/settings.functions";
import { unit } from "@/unit";
import { screenTitle } from "../-page-title";
import { useRecentSales } from "./-recent-sales";
import { unitProductionSearch } from "./-search";

export const Route = createFileRoute("/_um/")({
	head: () => ({ meta: [{ title: screenTitle("unit-production") }] }),
	validateSearch: unitProductionSearch,
	// only the toggle re-reads. the agent table's sort is the component's own state, and
	// naming it here would put a round trip behind a sort press
	loaderDeps: ({ search }) => search,
	// narrowed to an agent the unit carries, the agent's read is the whole screen: one call. the
	// unit's pair is read only where it will draw — no agent named, or a code the unit never carried
	loader: async ({ deps }) => {
		const { agent, ...period } = deps;
		const agentRead =
			agent === undefined ? null : await getUnitAgentProduction({ data: deps });
		if (agentRead?.production) {
			return {
				view: "agent" as const,
				choices: agentRead.choices,
				production: agentRead.production,
			};
		}
		const [performance, recentSales, choices] = await Promise.all([
			getPerformance({ data: period }),
			getRecentSales({ data: {} }),
			agentRead?.choices ??
				getUnitAgentProduction({ data: period }).then((read) => read.choices),
		]);
		return { view: "unit" as const, choices, performance, recentSales };
	},
	component: ProductionPage,
});

function ProductionPage() {
	const read = Route.useLoaderData();
	const { scope, agent } = Route.useSearch();
	const navigate = Route.useNavigate();

	// a code the unit never carried reads as the whole unit, and the filter says so
	const narrowedTo = read.view === "agent" ? agent : undefined;
	const onPeriodChange = (choice: PeriodChoice) =>
		navigate({
			search: narrowedTo ? { ...choice, agent: narrowedTo } : choice,
		});

	const filter = (
		<AgentFilter
			choices={read.choices}
			onChange={(code) =>
				navigate({
					search: (prev) => ({ ...prev, agent: code ?? undefined }),
				})
			}
			value={narrowedTo ?? null}
		/>
	);

	return read.view === "agent" ? (
		<AgentProduction
			filter={filter}
			leaderboard={read.production.leaderboard}
			leadsTeam={false}
			onPeriodChange={onPeriodChange}
			promotion={read.production.promotion}
			rank={read.production.rank}
			sales={read.production.carrier}
			scope={scope}
			unitName={unit.name}
		/>
	) : (
		<UnitProduction
			filter={filter}
			firstPage={read.recentSales}
			onPeriodChange={onPeriodChange}
			performance={read.performance}
			scope={scope}
		/>
	);
}

interface UnitProductionProps
	extends Pick<
		ProductionScreenProps,
		"performance" | "scope" | "onPeriodChange" | "filter"
	> {
	firstPage: RecentSalesPage;
}

/** the unit's own screen: its recent sales page on, and its targets saved */
function UnitProduction({
	performance,
	firstPage,
	scope,
	onPeriodChange,
	filter,
}: UnitProductionProps) {
	const { recentSales, onLoadMore } = useRecentSales(firstPage);
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers the write with a redirect, and
	// a direct call hands that to the dialog as a refusal the um can only stare at
	const saveTargets = useServerFn(saveUnitSalesTargets);

	const onSaveTargets = async (
		values: SalesTargetValues,
	): Promise<SaveTargetsOutcome> => {
		try {
			await saveTargets({ data: values });
		} catch (error) {
			// the seat check throws rather than returning a refusal; anything else it throws is a
			// failed save, and the dialog says so off the rejection
			if (isUmOnlyRefusal(error)) return { ok: false, reason: "forbidden" };
			throw error;
		}
		// the whole screen is read against the target, so the period re-reads before the dialog closes
		await router.invalidate();
		return { ok: true };
	};

	return (
		<ProductionScreen
			filter={filter}
			onLoadMore={onLoadMore}
			onSaveTargets={onSaveTargets}
			onPeriodChange={onPeriodChange}
			performance={performance}
			recentSales={recentSales}
			scope={scope}
		/>
	);
}
