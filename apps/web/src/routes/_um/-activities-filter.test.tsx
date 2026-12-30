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
import type { ComposerCategory } from "@/activity/compose-catalogue.server";
import type { UnitEventGroup } from "@/activity/unit-event.server";
import type { CatalogueComposerProps } from "@/components/um/catalogue-composer";
import type { UnitEventsScreenProps } from "@/components/um/unit-events-screen";
import type { UnitEventsPage } from "@/home/activities.server";
import { Route } from "./activities.index";

// the endpoints resolve bindings `cloudflare:workers` refuses a test; the loader is stood in below
vi.mock("@/home/activities.functions", () => ({}));
vi.mock("@/activity/compose-catalogue.functions", () => ({
	addCatalogueActivity: vi.fn(),
	addCatalogueCategory: vi.fn(),
	addCatalogueVariant: vi.fn(),
	deleteCatalogueActivity: vi.fn(),
	deleteCatalogueVariant: vi.fn(),
	renameCatalogueActivity: vi.fn(),
	renameCatalogueVariant: vi.fn(),
}));
vi.mock("@/activity/unit-event.functions", () => ({
	logUnitEvent: vi.fn(),
	removeUnitEventGroup: vi.fn(),
	untickUnitEventAttendee: vi.fn(),
}));

// the screens stand in for themselves: what they draw is their own tests'
const drawn = vi.hoisted(() => ({
	composer: null as CatalogueComposerProps | null,
	events: null as UnitEventsScreenProps | null,
}));
vi.mock("@/components/um/catalogue-composer", () => ({
	CatalogueComposer: (props: CatalogueComposerProps) => {
		drawn.composer = props;
		return props.below;
	},
}));
vi.mock("@/components/um/unit-events-screen", () => ({
	UnitEventsScreen: (props: UnitEventsScreenProps) => {
		drawn.events = props;
		return props.filter;
	},
}));

const MIA = "70106992";
const choices = [
	{ agentCode: "70180023", name: "SANDOVAL, ALEX" },
	{ agentCode: MIA, name: "TAN, MIA" },
];
const catalogue: ComposerCategory[] = [];
const miasEvents = [{ date: "2026-09-10" }] as UnitEventGroup[];
const unitEvents = [
	{ date: "2026-09-12" },
	{ date: "2026-09-10" },
] as UnitEventGroup[];

/** the read as the endpoint answers it: narrowed only to a code the unit carries */
function readFor(deps: { agent?: string }) {
	const narrowed = deps.agent === MIA;
	const page: UnitEventsPage = {
		date: "2026-09-16",
		unitActivities: [],
		attendees: choices,
		unitEvents: narrowed ? miasEvents : unitEvents,
		choices,
		agent: narrowed ? MIA : null,
	};
	return { catalogue, unitEvents: page };
}

async function mount(url: string) {
	drawn.composer = null;
	drawn.events = null;
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({ getParentRoute: () => root, id: "_um" });
	const activities = createRoute({
		getParentRoute: () => um,
		path: "/activities/",
		validateSearch: Route.options.validateSearch,
		loaderDeps: ({ search }) => search,
		loader: ({ deps }) => readFor(deps),
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([um.addChildren([activities])]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	const props = await waitFor(() => {
		if (drawn.composer === null || drawn.events === null) {
			throw new Error("Activities has not mounted");
		}
		return { composer: drawn.composer, events: drawn.events };
	});
	return { ...props, router };
}

it("draws the named agent's unit events, the filter naming them, the catalogue whole", async () => {
	const { composer, events } = await mount(`/activities?agent=${MIA}`);

	expect(events.unitEvents.unitEvents).toBe(miasEvents);
	expect(events.unitEvents.attendees).toBe(choices);
	expect(composer.categories).toBe(catalogue);
	expect(dom.getByRole("button", { name: "Agent: TAN, MIA" })).toBeTruthy();
});

it("clears the agent off the address", async () => {
	const { router } = await mount(`/activities?agent=${MIA}`);

	await userEvent.click(
		dom.getByRole("button", { name: "Show the whole unit" }),
	);

	await waitFor(() => expect(router.state.location.search).toEqual({}));
	await waitFor(() =>
		expect(drawn.events?.unitEvents.unitEvents).toBe(unitEvents),
	);
});

it("draws every unit event, the filter cleared, for a code the unit never carried", async () => {
	const { events } = await mount("/activities?agent=99999999");

	expect(events.unitEvents.unitEvents).toBe(unitEvents);
	expect(dom.getByRole("button", { name: "Agent: Whole unit" })).toBeTruthy();
});
