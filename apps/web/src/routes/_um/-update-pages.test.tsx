// @vitest-environment jsdom
import "@/testing/dom";
import {
	type AnyRoute,
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { unit } from "@/unit";
import { Route as CustomData } from "./update.custom-data";
import { Route as Dates } from "./update.dates";
import { Route as Persistency } from "./update.persistency";
import { Route as Reports } from "./update.reports";
import { Route as Requirements } from "./update.requirements";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
vi.mock("@/team/team.functions", () => ({ getUnitTeam: vi.fn() }));
vi.mock("@/carrier/import-context.functions", () => ({
	getImportContext: vi.fn(),
}));
vi.mock("@/carrier/import.functions", () => ({
	importAgentListPull: vi.fn(),
	importNapPull: vi.fn(),
	importPoliciesIssuedPull: vi.fn(),
	saveImportChoices: vi.fn(),
}));
vi.mock("@/carrier/persistency.functions", () => ({
	getPersistencyMonth: vi.fn(),
	savePersistency: vi.fn(),
}));
vi.mock("@/recruit/journey.functions", () => ({
	getJourney: vi.fn(),
	addRecruitJourneyItem: vi.fn(),
	renameRecruitJourneyItem: vi.fn(),
	reorderRecruitJourneyItems: vi.fn(),
	moveRecruitJourneyItem: vi.fn(),
}));
vi.mock("@/activity/occupation-sweep.functions", () => ({
	getOccupationSweep: vi.fn(),
	addOccupation: vi.fn(),
	foldOccupation: vi.fn(),
	leaveOccupation: vi.fn(),
}));
vi.mock("@/recruit/recruit-session.functions", () => ({
	getRecruitSessions: vi.fn(),
	scheduleSession: vi.fn(),
	editSession: vi.fn(),
	cancelSession: vi.fn(),
	markAttendance: vi.fn(),
}));

// each page straight under a pathless `_um`, as the sidebar reaches it: no update layout between
function mount(page: AnyRoute, path: string, data: unknown) {
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({
		getParentRoute: () => root,
		id: "_um",
		component: Outlet,
	});
	const route = createRoute({
		getParentRoute: () => um,
		path,
		loader: () => data,
		component: page.options.component,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([um.addChildren([route])]),
				history: createMemoryHistory({ initialEntries: [path] }),
			})}
		/>,
	);
}

const pages = [
	{
		route: Reports,
		path: "/update/reports",
		name: "Reports",
		data: {
			team: { manager: null, directs: [] },
			context: { agents: [], plans: [], lastUploaded: {} },
		},
	},
	{
		route: Persistency,
		path: "/update/persistency",
		name: "Persistency",
		data: {
			month: { month: "2026-08", entries: [], entered: 0, lastEdit: null },
			months: ["2026-08"],
		},
	},
	{
		route: Requirements,
		path: "/update/requirements",
		name: "Recruit requirements",
		data: [],
	},
	{
		route: Dates,
		path: "/update/dates",
		name: "Exam & briefing dates",
		data: { upcoming: [], past: [], choices: [] },
	},
	{
		route: CustomData,
		path: "/update/custom-data",
		name: "Custom data",
		data: { typed: [], list: [] },
	},
] as const;

describe.each(pages)("$path", ({ route, path, name, data }) => {
	it(`names the browser tab ${name}`, async () => {
		const head = await route.options.head?.({} as never);
		expect(head?.meta).toEqual([{ title: `${name} · ${unit.name}` }]);
	});

	it(`heads the page ${name}, with no tab strip above it`, async () => {
		mount(route as AnyRoute, path, data);
		expect(
			await screen.findByRole("heading", { level: 1, name }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("navigation", { name: "Update" }),
		).not.toBeInTheDocument();
	});
});
