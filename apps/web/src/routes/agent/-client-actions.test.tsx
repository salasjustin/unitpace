// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { type ClientActions, useClientActions } from "./-client-actions";

const CLIENT_ID = "4b0c1e2f-8a7d-4c3b-9e15-6d2a7f0b3c48";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	getMyClient: vi.fn(),
	moveMyClient: vi.fn(),
	saveMyClientDetails: vi.fn(),
	correctMyClientMove: vi.fn(),
	removeMyClientMove: vi.fn(),
}));
vi.mock("@/clients/clients.functions", () => server);

/** the hook under a router, which is what `useServerFn` and the re-read both need */
async function mount() {
	const held = { actions: null as ClientActions | null };
	const root = createRootRoute({
		component: () => {
			held.actions = useClientActions(CLIENT_ID);
			return null;
		},
	});
	const router = createRouter({
		routeTree: root,
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	await waitFor(() => {
		if (held.actions === null) throw new Error("the hook never ran");
	});
	const actions = held.actions;
	if (actions === null) throw new Error("the hook never ran");
	return { actions, invalidate };
}

const DETAILS = {
	alias: "Doc from the gym",
	occupationId: "doctor",
	warmth: "warm",
} as const;

it("writes the details the presentation filled in, then the step, and re-reads the page once", async () => {
	server.saveMyClientDetails.mockResolvedValue({ ok: true });
	server.moveMyClient.mockResolvedValue({ ok: true, activity: { id: "a1" } });
	const { actions, invalidate } = await mount();

	const outcome = await actions.onPresent({
		date: "2026-09-12",
		helpedBy: "70100100",
		details: { ...DETAILS },
	});

	expect(outcome).toMatchObject({ ok: true });
	// the client is the page's on both writes; neither takes one from the form
	expect(server.saveMyClientDetails).toHaveBeenCalledWith({
		data: { clientId: CLIENT_ID, ...DETAILS },
	});
	expect(server.moveMyClient).toHaveBeenCalledWith({
		data: {
			clientId: CLIENT_ID,
			step: "presented",
			date: "2026-09-12",
			helpedBy: "70100100",
		},
	});
	// the status is derived from the moves, so the persisted read is the only one that can show it
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("records no step when the details it came with are refused, and reports which refusal it was", async () => {
	server.saveMyClientDetails.mockResolvedValue({
		ok: false,
		reason: "unknown_occupation",
	});
	const { actions, invalidate } = await mount();

	expect(
		await actions.onPresent({ date: "2026-09-12", details: { ...DETAILS } }),
	).toEqual({ ok: false, reason: "unknown_occupation" });
	expect(server.moveMyClient).not.toHaveBeenCalled();
	expect(invalidate).not.toHaveBeenCalled();
});

it("re-reads the page on a write that landed, and leaves it alone on one that was refused", async () => {
	server.removeMyClientMove.mockResolvedValue({ ok: true });
	server.moveMyClient.mockResolvedValue({
		ok: false,
		reason: "step_already_recorded",
	});
	const { actions, invalidate } = await mount();

	expect(await actions.onRemoveMove("a1")).toEqual({ ok: true });
	expect(invalidate).toHaveBeenCalledTimes(1);

	expect(await actions.onMove({ step: "closed", date: "2026-09-16" })).toEqual({
		ok: false,
		reason: "step_already_recorded",
	});
	// a refusal is the screen's to report in place; there is nothing new to read
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("re-reads the page when the details landed and the step behind them was refused", async () => {
	server.saveMyClientDetails.mockResolvedValue({ ok: true });
	server.moveMyClient.mockResolvedValue({ ok: false, reason: "month_closed" });
	const { actions, invalidate } = await mount();

	expect(
		await actions.onPresent({ date: "2026-07-12", details: { ...DETAILS } }),
	).toEqual({ ok: false, reason: "month_closed" });
	// the details are written whatever the day turned out to be, so the page holds stale ones until
	// it is re-read — and the sheet reports the refusal against the date it was refused for
	expect(invalidate).toHaveBeenCalledTimes(1);
});
