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
import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type MockInstance, vi } from "vitest";
import type { TeamTableProps } from "@/components/um/team-table";
import { Route } from "./team.index";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	setAgentInactive: vi.fn(),
	getUnitTeam: vi.fn(),
	inviteSeat: vi.fn(),
	closeTeamSeat: vi.fn(),
	resendSeatInvite: vi.fn(),
}));
vi.mock("@/team/agent-detail.functions", () => ({
	setAgentInactive: server.setAgentInactive,
}));
vi.mock("@/team/team.functions", () => ({ getUnitTeam: server.getUnitTeam }));
vi.mock("@/auth/seats.functions", () => ({
	inviteSeat: server.inviteSeat,
	closeTeamSeat: server.closeTeamSeat,
	resendSeatInvite: server.resendSeatInvite,
}));

// the table stands in for itself: what the route owns is the sort it reads and the callbacks it hands down
const table = vi.hoisted(() => ({ props: null as TeamTableProps | null }));
vi.mock("@/components/um/team-table", () => ({
	TeamTable: (props: TeamTableProps) => {
		table.props = props;
		return null;
	},
}));

let invalidate: MockInstance;

beforeEach(() => {
	for (const fn of Object.values(server)) fn.mockReset();
	server.getUnitTeam.mockResolvedValue({ manager: null, directs: [] });
});

async function mount(url: string) {
	table.props = null;
	const root = createRootRoute({
		component: Outlet,
		beforeLoad: () => ({ seat: { role: "um" } }),
	});
	const team = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => root as never,
		path: "/team",
		validateSearch: Route.options.validateSearch,
		loader: Route.options.loader,
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([team]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	await waitFor(() => {
		if (table.props === null) throw new Error("the table has not mounted");
	});
	return router;
}

const props = () => {
	const mounted = table.props;
	if (mounted === null) throw new Error("the table has not mounted");
	const { onSort, onSetInactive } = mounted;
	if (!onSort || !onSetInactive)
		throw new Error("the table carries no callbacks");
	return { ...mounted, onSort, onSetInactive };
};

it("reads the sort off the url, and a direction with no column as the default order", async () => {
	await mount("/team?sort=manpower&dir=desc");
	expect(props().sort).toEqual({ key: "manpower", direction: "desc" });

	await mount("/team?dir=desc");
	expect(props().sort).toBeNull();
});

it("puts a pressed heading in the url, replacing the entry, and drops it on the third press", async () => {
	const router = await mount("/team");

	act(() => props().onSort("joined"));
	await waitFor(() =>
		expect(router.state.location.search).toEqual({
			sort: "joined",
			dir: "asc",
		}),
	);
	expect(router.history.length).toBe(1);

	act(() => props().onSort("joined"));
	await waitFor(() =>
		expect(router.state.location.search).toMatchObject({ dir: "desc" }),
	);

	act(() => props().onSort("joined"));
	await waitFor(() => expect(router.state.location.search).toEqual({}));
});

it("re-reads Team after the tag is set, and words each refusal", async () => {
	await mount("/team");
	const karina = { agentCode: "70100005" } as never;

	server.setAgentInactive.mockResolvedValueOnce({ ok: true });
	await expect(act(() => props().onSetInactive(karina, true))).resolves.toBe(
		null,
	);
	expect(server.setAgentInactive).toHaveBeenCalledWith({
		data: { agentCode: "70100005", inactive: true },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);

	server.setAgentInactive.mockResolvedValueOnce({
		ok: false,
		reason: "delisted_agent",
	});
	await expect(act(() => props().onSetInactive(karina, true))).resolves.toBe(
		"That agent has left the unit.",
	);
	server.setAgentInactive.mockResolvedValueOnce({
		ok: false,
		reason: "unknown_agent",
	});
	await expect(act(() => props().onSetInactive(karina, true))).resolves.toBe(
		"That agent is no longer on the team.",
	);
	expect(invalidate).toHaveBeenCalledTimes(1);
});
