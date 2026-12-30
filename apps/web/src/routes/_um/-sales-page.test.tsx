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
import { screen as dom, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { SalesActivityScreenProps } from "@/components/um/sales-activity-screen";
import type { SalesPage } from "@/home/activities.server";
import { Route } from "./sales";

// the endpoint resolves bindings `cloudflare:workers` refuses a test; the loader is stood in below
vi.mock("@/home/activities.functions", () => ({}));

// the real screen, its props kept: it draws the period switch the route hands it
const drawn = vi.hoisted(() => ({
	screen: null as SalesActivityScreenProps | null,
}));
vi.mock("@/components/um/sales-activity-screen", async (importOriginal) => {
	const { SalesActivityScreen } =
		await importOriginal<
			typeof import("@/components/um/sales-activity-screen")
		>();
	return {
		SalesActivityScreen: (props: SalesActivityScreenProps) => {
			drawn.screen = props;
			return <SalesActivityScreen {...props} />;
		},
	};
});

const MIA = "70106992";
const choices = [
	{ agentCode: "70180023", name: "SANDOVAL, ALEX" },
	{ agentCode: MIA, name: "TAN, MIA" },
];

/** the read as the endpoint answers it: narrowed only to a code the unit carries */
function readFor(deps: { agent?: string }): SalesPage {
	return {
		activity: {
			span: { start: "2026-09-01", end: "2026-09-16" },
			rows: [],
			unit: { approached: 0, presented: 0, closed: 0, submitted: 0 },
		},
		funnel: [],
		clients: { warmth: [], noWarmth: 0, occupations: [] },
		bounds: { earliest: "2026-03-02", latest: "2026-09-16" },
		choices,
		agent: deps.agent === MIA ? MIA : null,
	};
}

async function mount(url: string) {
	drawn.screen = null;
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({ getParentRoute: () => root, id: "_um" });
	const sales = createRoute({
		getParentRoute: () => um,
		path: "sales",
		validateSearch: Route.options.validateSearch,
		search: Route.options.search,
		loaderDeps: ({ search }) => search,
		loader: ({ deps }) => readFor(deps),
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([um.addChildren([sales])]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	const screen = await waitFor(() => {
		if (drawn.screen === null) throw new Error("Sales has not mounted");
		return drawn.screen;
	});
	return { screen, router };
}

it("marks the named agent's row, the filter naming them", async () => {
	const { screen } = await mount(`/sales?agent=${MIA}`);

	expect(screen.markedAgentCode).toBe(MIA);
	expect(screen.agentName).toBe("TAN, MIA");
	expect(dom.getByRole("button", { name: "Agent: TAN, MIA" })).toBeTruthy();
});

it("draws one period switch, the screen's", async () => {
	await mount(`/sales?agent=${MIA}`);

	expect(dom.getAllByRole("radiogroup", { name: "Period" })).toHaveLength(1);
});

it("draws the whole unit, the filter cleared, for a code the unit never carried", async () => {
	const { screen } = await mount("/sales?agent=99999999");

	expect(screen.markedAgentCode).toBeUndefined();
	expect(screen.agentName).toBeUndefined();
	expect(dom.getByRole("button", { name: "Agent: Whole unit" })).toBeTruthy();
});

it("keeps the agent when the period changes", async () => {
	const { router } = await mount(`/sales?agent=${MIA}`);

	await userEvent.click(dom.getByRole("radio", { name: "Year to date" }));

	await waitFor(() =>
		expect(router.state.location.search).toEqual({
			scope: "year",
			agent: MIA,
		}),
	);
});

it("clears the agent off the address, keeping the period", async () => {
	const { router } = await mount(`/sales?scope=year&agent=${MIA}`);

	await userEvent.click(
		dom.getByRole("button", { name: "Show the whole unit" }),
	);

	await waitFor(() =>
		expect(router.state.location.search).toEqual({ scope: "year" }),
	);
});
