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
import { expect, it, type MockInstance, vi } from "vitest";
import type { ApproachDeltas } from "@/activity/funnels";
import type { AgentHomeProps } from "@/components/agent/agent-home";
import { DayLockedError } from "@/components/agent/day-locked";
import { Route } from "./index";

const TODAY = "2026-09-16";
const VIEWER = "0012345";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	getHome: vi.fn(),
	adjustMyApproaches: vi.fn(),
	logMyActivity: vi.fn(),
	startMyClient: vi.fn(),
}));
vi.mock("@/agent/agent.functions", () => ({ getHome: server.getHome }));
vi.mock("@/activity/activity.functions", () => ({
	adjustMyApproaches: server.adjustMyApproaches,
	logMyActivity: server.logMyActivity,
}));
vi.mock("@/clients/clients.functions", () => ({
	startMyClient: server.startMyClient,
}));
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

// the screen stands in for itself: the counter's own ledger is tested with the counter
const screen = vi.hoisted(() => ({ props: null as AgentHomeProps | null }));
vi.mock("@/components/agent/agent-home", () => ({
	AgentHome: (props: AgentHomeProps) => {
		screen.props = props;
		return null;
	},
}));

const noApproaches = { plain: 0, sell: 0, hire: 0, invite: 0 };

let navigate: MockInstance;

/** the route under the ids the real tree gives it, so its own hooks find their match */
function mount() {
	screen.props = null;
	server.getHome.mockResolvedValue({
		today: { date: TODAY, approaches: noApproaches },
		loggable: [
			{
				id: "social",
				name: "Social",
				activities: [
					{
						id: "post",
						name: "Post",
						recordedBy: "agent",
						defaultPoints: null,
						axes: [],
					},
				],
			},
		],
		occupations: [{ id: "doctor", name: "Doctor" }],
		helpers: [{ agentCode: "70100100", name: "Josefa Ramos" }],
	});
	const root = createRootRoute({ component: Outlet });
	const area = createRoute({
		getParentRoute: () => root,
		path: "/agent",
		beforeLoad: () => ({ seat: { agentCode: VIEWER } }),
		component: Outlet,
	});
	const home = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => area as never,
		path: "/",
		loader: Route.options.loader,
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([area.addChildren([home])]),
		history: createMemoryHistory({ initialEntries: ["/agent"] }),
	});
	// the destinations are not in this tree: where the screen goes is the call, not a render
	navigate = vi.spyOn(router, "navigate").mockResolvedValue();
	toast.success.mockClear();
	render(<RouterProvider router={router} />);
	return waitFor(() => {
		const mounted = screen.props;
		if (mounted === null) throw new Error("Home has not mounted");
		return mounted;
	});
}

/** one tap of the plain approach, flushed straight through: the ledger is the counter's, not here */
const tap = (onAdjust: (deltas: ApproachDeltas) => Promise<void>) =>
	act(() => onAdjust({ plain: 1 }));

it("holds the day the write answers with, against the day it counted", async () => {
	const home = await mount();
	server.adjustMyApproaches.mockResolvedValue({
		ok: true,
		approaches: { ...noApproaches, plain: 1 },
	});

	await tap(home.onAdjust);

	expect(server.adjustMyApproaches).toHaveBeenCalledWith({
		data: { date: TODAY, deltas: { plain: 1 } },
		fetch: expect.any(Function),
	});
	expect(screen.props?.today).toEqual({
		date: TODAY,
		approaches: { ...noApproaches, plain: 1 },
	});
});

it("sends the count as a keepalive request, so it outlives a page that is unloading", async () => {
	const home = await mount();
	server.adjustMyApproaches.mockResolvedValue({
		ok: true,
		approaches: { ...noApproaches, plain: 1 },
	});
	const network = vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response());

	await tap(home.onAdjust);

	const sent = server.adjustMyApproaches.mock.lastCall?.[0].fetch;
	await sent("/_serverFn/adjust", { method: "POST", body: "{}" });
	expect(network).toHaveBeenCalledWith("/_serverFn/adjust", {
		method: "POST",
		body: "{}",
		keepalive: true,
	});
	network.mockRestore();
});

it("goes to sign-in rather than reading a day off a dead session", async () => {
	const home = await mount();
	// what `useServerFn` answers an expired session with: its own navigation, which is no day
	server.adjustMyApproaches.mockResolvedValue(undefined);

	await expect(tap(home.onAdjust)).resolves.toBeUndefined();
	expect(screen.props?.today).toEqual({
		date: TODAY,
		approaches: noApproaches,
	});
});

it("reports a month nobody reopens as the day closing", async () => {
	const home = await mount();
	server.adjustMyApproaches.mockResolvedValue({
		ok: false,
		reason: "month_closed",
	});

	await expect(tap(home.onAdjust)).rejects.toThrow(DayLockedError);
});

/** one entry off the sheet, on the day home loaded against */
const entry = {
	date: TODAY,
	activityTypeId: "post",
	variantIds: ["post-where-instagram"],
};

it("goes to Activity once an activity is logged, and says what was logged there", async () => {
	const home = await mount();
	server.logMyActivity.mockResolvedValue({ ok: true, activity: { id: "a1" } });

	await expect(act(() => home.onLog(entry))).resolves.toEqual({ ok: true });

	expect(server.logMyActivity).toHaveBeenCalledWith({ data: entry });
	await waitFor(() =>
		expect(toast.success).toHaveBeenCalledWith("Post logged."),
	);
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({ to: "/agent/activity" }),
	);
});

it("says only that it logged when the catalogue no longer names the activity", async () => {
	const home = await mount();
	server.logMyActivity.mockResolvedValue({ ok: true, activity: { id: "a1" } });

	await act(() => home.onLog({ ...entry, activityTypeId: "renamed-away" }));

	await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Logged."));
});

it("words a month nobody reopens on the control that picked the day", async () => {
	const home = await mount();
	server.logMyActivity.mockResolvedValue({
		ok: false,
		reason: "month_closed",
	});

	await expect(act(() => home.onLog(entry))).resolves.toEqual({
		ok: false,
		problem: "closed_month",
	});
});

it("words every other refusal as a save that did not land", async () => {
	const home = await mount();
	// the sheet cannot pick one of these, and the endpoint behind it is reachable without the sheet
	server.logMyActivity.mockResolvedValue({
		ok: false,
		reason: "not_an_agent_activity",
	});

	await expect(act(() => home.onLog(entry))).resolves.toEqual({
		ok: false,
		problem: "unavailable",
	});
});

it("tells a dead session nothing: sign-in is already where the screen went", async () => {
	const home = await mount();
	server.logMyActivity.mockResolvedValue(undefined);

	await expect(act(() => home.onLog(entry))).resolves.toEqual({ ok: true });
});

/** the one field the sheet requires, as it submits a client nothing else is known about */
const draft = { alias: "Dr. Mango" };

it("goes to the new client's page once a scheduled one is written, naming the appointment", async () => {
	const home = await mount();
	server.startMyClient.mockResolvedValue({ ok: true, id: "c1" });
	const booked = { ...draft, scheduledOn: TODAY };

	await expect(act(() => home.onSchedule(booked))).resolves.toEqual({
		ok: true,
	});

	expect(server.startMyClient).toHaveBeenCalledWith({ data: booked });
	await waitFor(() =>
		expect(toast.success).toHaveBeenCalledWith(
			"Appointment set with “Dr. Mango” on Wed, 16 Sep.",
		),
	);
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			to: "/agent/clients/$clientId",
			params: { clientId: "c1" },
		}),
	);
});

it("leaves the day out of the toast when the appointment has none", async () => {
	const home = await mount();
	server.startMyClient.mockResolvedValue({ ok: true, id: "c1" });

	await act(() => home.onSchedule(draft));

	await waitFor(() =>
		expect(toast.success).toHaveBeenCalledWith(
			"Appointment set with “Dr. Mango”.",
		),
	);
});

it("words a refusal the sheet cannot cause as a save that did not land", async () => {
	const home = await mount();
	// neither reason is reachable from a rendered sheet; the endpoint behind it is reachable without one
	server.startMyClient.mockResolvedValue({
		ok: false,
		reason: "no_agent_code",
	});

	await expect(act(() => home.onSchedule(draft))).resolves.toEqual({
		ok: false,
		problem: "unavailable",
	});
});

it("tells a dead session nothing about the client either", async () => {
	const home = await mount();
	server.startMyClient.mockResolvedValue(undefined);

	await expect(act(() => home.onSchedule(draft))).resolves.toEqual({
		ok: true,
	});
	expect(navigate).not.toHaveBeenCalled();
	expect(toast.success).not.toHaveBeenCalled();
});

it("carries the unit's occupation list from the one load Home already costs", async () => {
	const home = await mount();
	expect(home.occupations).toEqual([{ id: "doctor", name: "Doctor" }]);
});
