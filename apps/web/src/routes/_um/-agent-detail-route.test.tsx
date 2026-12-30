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
import type { AgentDetailViewProps } from "@/components/um/agent-detail";
import { Route } from "./team.$agentCode";

const AGENT = "70100100";
const CHALLENGE = "c1";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	getAgentDetail: vi.fn(),
	setReportsTo: vi.fn(),
	setAgentInactive: vi.fn(),
	getUnitTeam: vi.fn(),
	getAgentPromotion: vi.fn(),
	addMemberToChallenge: vi.fn(),
	closeTeamSeat: vi.fn(),
	resendSeatInvite: vi.fn(),
}));
vi.mock("@/team/agent-detail.functions", () => ({
	getAgentDetail: server.getAgentDetail,
	setReportsTo: server.setReportsTo,
	setAgentInactive: server.setAgentInactive,
}));
vi.mock("@/team/team.functions", () => ({ getUnitTeam: server.getUnitTeam }));
vi.mock("@/carrier/promotion.functions", () => ({
	getAgentPromotion: server.getAgentPromotion,
}));
vi.mock("@/challenge/compose-challenge.functions", () => ({
	addMemberToChallenge: server.addMemberToChallenge,
}));
vi.mock("@/auth/seats.functions", () => ({
	closeTeamSeat: server.closeTeamSeat,
	resendSeatInvite: server.resendSeatInvite,
}));

// the screen stands in for itself: what the route owns is the callbacks it hands down
const screen = vi.hoisted(() => ({
	props: null as AgentDetailViewProps | null,
}));
vi.mock("@/components/um/agent-detail", () => ({
	AgentDetailView: (props: AgentDetailViewProps) => {
		screen.props = props;
		return null;
	},
}));

let invalidate: MockInstance;

beforeEach(() => {
	for (const fn of Object.values(server)) fn.mockReset();
	server.getAgentDetail.mockResolvedValue({
		kind: "seat",
		member: { id: "seat-1", agentCode: AGENT },
		challenges: [],
		joinable: [{ id: CHALLENGE }],
	});
	server.getUnitTeam.mockResolvedValue({ manager: null, directs: [] });
	server.getAgentPromotion.mockResolvedValue(null);
});

/** the route under the ids the real tree gives it, so its own hooks find their match */
async function mount() {
	screen.props = null;
	const root = createRootRoute({ component: Outlet });
	const detail = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => root as never,
		path: "/team/$agentCode",
		loader: Route.options.loader,
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([detail]),
		history: createMemoryHistory({ initialEntries: [`/team/${AGENT}`] }),
	});
	invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	return waitFor(() => {
		const mounted = screen.props;
		if (mounted === null) throw new Error("the detail has not mounted");
		return mounted;
	});
}

it("re-reads the page when a challenge refuses the agent, so an ended one leaves the chooser", async () => {
	const view = await mount();
	server.addMemberToChallenge.mockResolvedValue({
		ok: false,
		reason: "ended",
	});

	await expect(act(() => view.onAddToChallenge(CHALLENGE))).resolves.toEqual({
		ok: false,
		reason: "gone",
	});
	expect(server.addMemberToChallenge).toHaveBeenCalledWith({
		data: { challengeId: CHALLENGE, agentCode: AGENT },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

// the detail page's chooser offers every running challenge, so an inactive agent reaches this
// refusal; the route has no wording for it and reads every refusal as a challenge gone
it("reads an inactive agent's refusal as gone and re-reads the page", async () => {
	const view = await mount();
	server.addMemberToChallenge.mockResolvedValue({
		ok: false,
		reason: "inactive_agent",
	});

	await expect(act(() => view.onAddToChallenge(CHALLENGE))).resolves.toEqual({
		ok: false,
		reason: "gone",
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

const KARINA = { agentCode: AGENT } as never;

const setTag = (view: AgentDetailViewProps, inactive: boolean) => {
	if (!view.onSetInactive) throw new Error("the view carries no tag callback");
	return view.onSetInactive(KARINA, inactive);
};

it("re-reads the page after the tag is set, and hands the view no message", async () => {
	const view = await mount();
	server.setAgentInactive.mockResolvedValue({ ok: true, inactiveSince: "x" });

	await expect(act(() => setTag(view, true))).resolves.toBeNull();

	expect(server.setAgentInactive).toHaveBeenCalledWith({
		data: { agentCode: AGENT, inactive: true },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("words the refusal for an agent who has left the unit, and leaves the page as read", async () => {
	const view = await mount();
	server.setAgentInactive.mockResolvedValue({
		ok: false,
		reason: "delisted_agent",
	});

	await expect(act(() => setTag(view, true))).resolves.toBe(
		"That agent has left the unit.",
	);
	expect(invalidate).not.toHaveBeenCalled();
});

it("words the refusal for an agent nobody carries", async () => {
	const view = await mount();
	server.setAgentInactive.mockResolvedValue({
		ok: false,
		reason: "unknown_agent",
	});

	await expect(act(() => setTag(view, false))).resolves.toBe(
		"That agent is no longer on the team.",
	);
});
