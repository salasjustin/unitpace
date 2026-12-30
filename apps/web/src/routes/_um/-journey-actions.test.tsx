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
import { type JourneyActions, useJourneyActions } from "./-journey-actions";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	addRecruitJourneyItem: vi.fn(),
	renameRecruitJourneyItem: vi.fn(),
	reorderRecruitJourneyItems: vi.fn(),
	moveRecruitJourneyItem: vi.fn(),
}));
vi.mock("@/recruit/journey.functions", () => server);

type Entry<K extends keyof JourneyActions> = Parameters<JourneyActions[K]>[0];

/** the hook under a router, which is what `useServerFn` and the re-read both need */
async function mount() {
	const held = { actions: null as JourneyActions | null };
	const root = createRootRoute({
		component: () => {
			held.actions = useJourneyActions();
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

it("adds through the endpoint, hands back its outcome and re-reads the journey once", async () => {
	server.addRecruitJourneyItem.mockResolvedValue({ ok: true, id: "new-item" });
	const { actions, invalidate } = await mount();

	const outcome = await actions.onAdd({
		group: "btc",
		name: "BTC attendance",
		kind: "dated",
	});

	expect(outcome).toEqual({ ok: true, id: "new-item" });
	expect(server.addRecruitJourneyItem).toHaveBeenCalledWith({
		data: { group: "btc", name: "BTC attendance", kind: "dated" },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("hands back a refusal as it came and leaves the journey unread", async () => {
	const refused = {
		ok: false,
		reason: "duplicate_name",
		held: { id: "licensing-paid", name: "Paid" },
	};
	server.moveRecruitJourneyItem.mockResolvedValue(refused);
	const { actions, invalidate } = await mount();

	const outcome = await actions.onMove({
		itemId: "btc-paid",
		toGroup: "licensing",
	});

	expect(outcome).toEqual(refused);
	expect(invalidate).not.toHaveBeenCalled();
});

it("sends a rename, a reorder and a move each to its own endpoint", async () => {
	for (const write of [
		server.renameRecruitJourneyItem,
		server.reorderRecruitJourneyItems,
		server.moveRecruitJourneyItem,
	]) {
		write.mockReset().mockResolvedValue({ ok: true });
	}
	const { actions, invalidate } = await mount();
	const rename: Entry<"onRename"> = {
		itemId: "application-sss",
		name: "Proof of SSS number",
		note: null,
	};
	const reorder: Entry<"onReorder"> = {
		group: "rop-1",
		orderedIds: ["rop-1-ilt-2", "rop-1-ilt-1"],
	};
	const move: Entry<"onMove"> = {
		itemId: "exam-official-receipt",
		toGroup: "mtm-debriefing",
	};

	await actions.onRename(rename);
	await actions.onReorder(reorder);
	await actions.onMove(move);

	expect(server.renameRecruitJourneyItem).toHaveBeenCalledWith({
		data: rename,
	});
	expect(server.reorderRecruitJourneyItems).toHaveBeenCalledWith({
		data: reorder,
	});
	expect(server.moveRecruitJourneyItem).toHaveBeenCalledWith({ data: move });
	expect(invalidate).toHaveBeenCalledTimes(3);
});
