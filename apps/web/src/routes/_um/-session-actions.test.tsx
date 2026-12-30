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
import { type SessionActions, useSessionActions } from "./-session-actions";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	scheduleSession: vi.fn(),
	editSession: vi.fn(),
	cancelSession: vi.fn(),
	markAttendance: vi.fn(),
}));
vi.mock("@/recruit/recruit-session.functions", () => server);

type Entry<K extends keyof SessionActions> = Parameters<SessionActions[K]>[0];

const ELLA = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";
const SESSION = "5d1c9e7a-2b3f-4a6d-8e9f-0a1b2c3d4e5f";

/** the hook under a router, which is what `useServerFn` and the re-read both need */
async function mount() {
	const held = { actions: null as SessionActions | null };
	const root = createRootRoute({
		component: () => {
			held.actions = useSessionActions();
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

it("schedules through the endpoint, hands back its outcome and re-reads the page once", async () => {
	server.scheduleSession.mockResolvedValue({ ok: true, sessionId: SESSION });
	const { actions, invalidate } = await mount();
	const sitting: Entry<"onSchedule"> = {
		itemId: "exam-sitting",
		heldOn: "2026-10-02",
		place: "Makati",
		recruitIds: [ELLA],
	};

	const outcome = await actions.onSchedule(sitting);

	expect(outcome).toEqual({ ok: true, sessionId: SESSION });
	expect(server.scheduleSession).toHaveBeenCalledWith({ data: sitting });
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("hands back a refusal as it came and leaves the page unread", async () => {
	const refused = {
		ok: false,
		reason: "already_scheduled",
		held: [
			{
				recruitId: ELLA,
				name: "Ella Villanueva",
				sessionId: SESSION,
				heldOn: "2026-10-02",
			},
		],
	};
	server.scheduleSession.mockResolvedValue(refused);
	const { actions, invalidate } = await mount();

	const outcome = await actions.onSchedule({
		itemId: "exam-sitting",
		heldOn: "2026-10-09",
		recruitIds: [ELLA],
	});

	expect(outcome).toEqual(refused);
	expect(invalidate).not.toHaveBeenCalled();
});

it("sends an edit, a cancel and a mark each to its own endpoint", async () => {
	for (const write of [
		server.editSession,
		server.cancelSession,
		server.markAttendance,
	]) {
		write.mockReset().mockResolvedValue({ ok: true });
	}
	const { actions, invalidate } = await mount();
	const edit: Entry<"onEdit"> = { sessionId: SESSION, place: "Ortigas" };
	const cancel: Entry<"onCancel"> = { sessionId: SESSION };
	const mark: Entry<"onMarkAttendance"> = {
		sessionId: SESSION,
		attended: [ELLA],
	};

	await actions.onEdit(edit);
	await actions.onCancel(cancel);
	await actions.onMarkAttendance(mark);

	expect(server.editSession).toHaveBeenCalledWith({ data: edit });
	expect(server.cancelSession).toHaveBeenCalledWith({ data: cancel });
	expect(server.markAttendance).toHaveBeenCalledWith({ data: mark });
	expect(invalidate).toHaveBeenCalledTimes(3);
});
