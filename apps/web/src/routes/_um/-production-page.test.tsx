// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, screen as dom, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { RecentSalesPage } from "@/carrier/issued-sales.server";
import type { Performance } from "@/carrier/performance.server";
import type { AgentProductionProps } from "@/components/agent/agent-production";
import type { ProductionScreenProps } from "@/components/um/production-screen";
import type { readUnitAgentProduction } from "@/rank/production.server";
import { Route } from "./index";

// the endpoints resolve bindings `cloudflare:workers` refuses a test; the loader is stood in below
vi.mock("@/carrier/performance.functions", () => ({}));
vi.mock("@/carrier/issued-sales.functions", () => ({
	getRecentSales: vi.fn(),
}));
vi.mock("@/rank/production.functions", () => ({}));
vi.mock("@/settings/settings.functions", () => ({
	saveUnitSalesTargets: vi.fn(),
}));

// the screen stands in for itself: what it draws is its own test's
const screen = vi.hoisted(() => ({
	props: null as ProductionScreenProps | null,
}));
vi.mock("@/components/um/production-screen", () => ({
	ProductionScreen: (props: ProductionScreenProps) => {
		screen.props = props;
		return props.filter;
	},
}));

const agentScreen = vi.hoisted(() => ({
	props: null as AgentProductionProps | null,
}));
vi.mock("@/components/agent/agent-production", () => ({
	AgentProduction: (props: AgentProductionProps) => {
		agentScreen.props = props;
		return props.filter;
	},
}));

type AgentFilterRead = Awaited<ReturnType<typeof readUnitAgentProduction>>;
type AgentRead = NonNullable<AgentFilterRead["production"]>;

const MIA = "70106992";
const choices = [
	{ agentCode: "70180023", name: "SANDOVAL, ALEX" },
	{ agentCode: MIA, name: "TAN, MIA" },
];
const agentRead = {
	carrier: null,
	promotion: null,
	rank: null,
	leaderboard: { asOf: null },
} as unknown as AgentRead;

const performance = { scope: "year" } as unknown as Performance;
const firstPage: RecentSalesPage = { rows: [], next: null };

/** the site root under the id the real tree gives it */
function start(url: string, agentFilter: AgentFilterRead) {
	screen.props = null;
	agentScreen.props = null;
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({ getParentRoute: () => root, id: "_um" });
	const production = createRoute({
		getParentRoute: () => um,
		path: "/",
		validateSearch: Route.options.validateSearch,
		loader: () =>
			agentFilter.production === null
				? {
						view: "unit" as const,
						choices: agentFilter.choices,
						performance,
						recentSales: firstPage,
					}
				: {
						view: "agent" as const,
						choices: agentFilter.choices,
						production: agentFilter.production,
					},
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([um.addChildren([production])]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	return router;
}

/** the unit's own screen, with the filter offering the unit and no agent read */
async function mount(
	url: string,
	agentFilter: AgentFilterRead = { choices, production: null },
) {
	const router = start(url, agentFilter);
	const props = await waitFor(() => {
		if (screen.props === null) throw new Error("Production has not mounted");
		return screen.props;
	});
	return { props, router };
}

/** the same route narrowed to one agent whose production the read found */
async function mountAgent(url: string) {
	const router = start(url, { choices, production: agentRead });
	const props = await waitFor(() => {
		if (agentScreen.props === null) throw new Error("no agent screen");
		return agentScreen.props;
	});
	return { props, router };
}

it("draws Production at the site root, over the period the url names", async () => {
	const { props } = await mount("/?scope=year");

	expect(props.scope).toBe("year");
	expect(props.performance).toBe(performance);
	expect(props.recentSales).toBe(firstPage);
});

it("puts a picked period on the site root's address", async () => {
	const { props, router } = await mount("/");

	act(() => {
		props.onPeriodChange({ scope: "year" });
	});

	await waitFor(() => expect(router.state.location.href).toBe("/?scope=year"));
});

it("draws the named agent's own Production in place of the unit's, the filter naming them", async () => {
	const { props, router } = await mountAgent("/?scope=year&agent=70106992");

	expect(props.scope).toBe("year");
	expect(props.leadsTeam).toBe(false);
	expect(props.leaderboard).toBe(agentRead.leaderboard);
	expect(screen.props).toBeNull();
	expect(dom.getByRole("button", { name: "Agent: TAN, MIA" })).toBeTruthy();

	act(() => {
		props.onPeriodChange({ scope: "month" });
	});
	await waitFor(() =>
		expect(router.state.location.search).toEqual({
			scope: "month",
			agent: MIA,
		}),
	);
});

it("clears the agent off the address, keeping the period", async () => {
	const { router } = await mountAgent("/?scope=year&agent=70106992");

	await userEvent.click(
		dom.getByRole("button", { name: "Show the whole unit" }),
	);

	await waitFor(() =>
		expect(router.state.location.search).toEqual({ scope: "year" }),
	);
});

it("draws the whole unit, the filter cleared, for a code the unit never carried", async () => {
	const { props } = await mount("/?agent=99999999");

	expect(props.scope).toBe("month");
	expect(agentScreen.props).toBeNull();
	expect(dom.getByRole("button", { name: "Agent: Whole unit" })).toBeTruthy();
});
