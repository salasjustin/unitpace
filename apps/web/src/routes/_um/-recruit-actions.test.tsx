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
import { type RecruitActions, useRecruitActions } from "./-recruit-actions";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	tickRecruitJourneyItem: vi.fn(),
	untickRecruitJourneyItem: vi.fn(),
	setRecruitRoute: vi.fn(),
	setRecruitCode: vi.fn(),
	makeRecruitAnAgent: vi.fn(),
	removeRecruitByHand: vi.fn(),
	linkRecruitToSignUp: vi.fn(),
}));
vi.mock("@/recruit/recruit-record.functions", () => server);

type Entry<K extends keyof RecruitActions> = Parameters<RecruitActions[K]>[0];

const RECRUIT = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

/** the hook under a router, which is what `useServerFn` and the re-read both need */
async function mount() {
	const held = { actions: null as RecruitActions | null };
	const root = createRootRoute({
		component: () => {
			held.actions = useRecruitActions();
			return null;
		},
	});
	const router = createRouter({
		routeTree: root,
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	const navigate = vi.spyOn(router, "navigate").mockResolvedValue();
	const clearCache = vi.spyOn(router, "clearCache");
	render(<RouterProvider router={router} />);
	await waitFor(() => {
		if (held.actions === null) throw new Error("the hook never ran");
	});
	const actions = held.actions;
	if (actions === null) throw new Error("the hook never ran");
	return { actions, invalidate, navigate, clearCache };
}

it("ticks through the endpoint, hands back its outcome and re-reads the page once", async () => {
	server.tickRecruitJourneyItem.mockResolvedValue({
		ok: true,
		completedGroup: "btc",
	});
	const { actions, invalidate } = await mount();
	const payment: Entry<"onTick"> = {
		recruitId: RECRUIT,
		itemId: "btc-paid",
		doneOn: "2026-05-16",
		receiptNumber: "0041187",
	};

	const outcome = await actions.onTick(payment);

	expect(outcome).toEqual({ ok: true, completedGroup: "btc" });
	expect(server.tickRecruitJourneyItem).toHaveBeenCalledWith({ data: payment });
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("hands back a refusal as it came and leaves the page unread", async () => {
	const refused = { ok: false, reason: "receipt_required" };
	server.tickRecruitJourneyItem.mockResolvedValue(refused);
	const { actions, invalidate } = await mount();

	const outcome = await actions.onTick({
		recruitId: RECRUIT,
		itemId: "btc-paid",
		doneOn: "2026-05-16",
	});

	expect(outcome).toEqual(refused);
	expect(invalidate).not.toHaveBeenCalled();
});

it("sends an untick, a route, a code and a conversion each to its own endpoint", async () => {
	for (const write of [
		server.untickRecruitJourneyItem,
		server.setRecruitRoute,
		server.setRecruitCode,
		server.makeRecruitAnAgent,
	]) {
		write.mockReset().mockResolvedValue({ ok: true });
	}
	const { actions, invalidate } = await mount();
	const untick: Entry<"onUntick"> = {
		recruitId: RECRUIT,
		itemId: "exam-results",
	};
	const route: Entry<"onSetRoute"> = { recruitId: RECRUIT, route: "ic-online" };
	const code: Entry<"onSetAgentCode"> = {
		recruitId: RECRUIT,
		agentCode: "71009999",
	};

	await actions.onUntick(untick);
	await actions.onSetRoute(route);
	await actions.onSetAgentCode(code);
	await actions.onMakeAgent({ recruitId: RECRUIT });

	expect(server.untickRecruitJourneyItem).toHaveBeenCalledWith({
		data: untick,
	});
	expect(server.setRecruitRoute).toHaveBeenCalledWith({ data: route });
	expect(server.setRecruitCode).toHaveBeenCalledWith({ data: code });
	expect(server.makeRecruitAnAgent).toHaveBeenCalledWith({
		data: { recruitId: RECRUIT },
	});
	expect(invalidate).toHaveBeenCalledTimes(4);
});

it("folds a record added by hand into the sign-up and re-reads the page before answering", async () => {
	server.linkRecruitToSignUp.mockResolvedValue({ ok: true });
	const { actions, invalidate } = await mount();
	const link: Entry<"onLink"> = { signUpId: RECRUIT, offAppId: "off-app-1" };

	await expect(actions.onLink(link)).resolves.toEqual({ ok: true });

	expect(server.linkRecruitToSignUp).toHaveBeenCalledWith({ data: link });
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("leaves for the list once a record added by hand is removed, the page being gone", async () => {
	server.removeRecruitByHand.mockResolvedValue({ ok: true });
	const { actions, navigate, clearCache } = await mount();

	await expect(actions.onRemove({ recruitId: RECRUIT })).resolves.toEqual({
		ok: true,
	});

	expect(server.removeRecruitByHand).toHaveBeenCalledWith({
		data: { recruitId: RECRUIT },
	});
	expect(navigate).toHaveBeenCalledWith({ to: "/recruitment" });
	const [{ filter }] = clearCache.mock.calls[0] as [
		{ filter: (match: { routeId: string }) => boolean },
	];
	expect(filter({ routeId: "/_um/recruitment/" })).toBe(true);
	expect(filter({ routeId: "/_um" })).toBe(false);
	expect(clearCache.mock.invocationCallOrder[0]).toBeLessThan(
		navigate.mock.invocationCallOrder[0] ?? 0,
	);
});

it("stays on the page when the removal is refused", async () => {
	const refused = { ok: false, reason: "has_progress" };
	server.removeRecruitByHand.mockResolvedValue(refused);
	const { actions, navigate, invalidate } = await mount();

	await expect(actions.onRemove({ recruitId: RECRUIT })).resolves.toEqual(
		refused,
	);

	expect(navigate).not.toHaveBeenCalled();
	expect(invalidate).not.toHaveBeenCalled();
});

it("leaves a removal pending when the session has died, wording nothing and leaving for nowhere", async () => {
	// an expired session: `useServerFn` follows the redirect to sign-in and resolves no outcome
	server.removeRecruitByHand.mockResolvedValue(undefined);
	const { actions, navigate, clearCache } = await mount();

	const pressed = actions.onRemove({ recruitId: RECRUIT });
	const settled = await Promise.race([
		pressed.then(
			() => "resolved",
			() => "rejected",
		),
		new Promise((resolve) => setTimeout(resolve, 0, "pending")),
	]);

	expect(settled).toBe("pending");
	expect(navigate).not.toHaveBeenCalled();
	expect(clearCache).not.toHaveBeenCalled();
});
