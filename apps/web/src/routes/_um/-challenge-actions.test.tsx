// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ChallengeComposerActions } from "@/components/challenge/challenge-composer";
import {
	useChallengeActions,
	useDeleteChallenge,
	useStartChallengeFrom,
} from "./-challenge-actions";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	addChallengeFrom: vi.fn(),
	addGroupToChallenge: vi.fn(),
	addRowOnTheSpot: vi.fn(),
	addRowToChallenge: vi.fn(),
	moveChallengeWindow: vi.fn(),
	moveRowToGroup: vi.fn(),
	orderChallengeGroups: vi.fn(),
	removeChallenge: vi.fn(),
	removeChallengeGroup: vi.fn(),
	removeChallengeRow: vi.fn(),
	retitleChallenge: vi.fn(),
	retitleChallengeGroup: vi.fn(),
	setFirstDaysOfChallenge: vi.fn(),
	setGoalOfChallenge: vi.fn(),
	setMembersOfChallenge: vi.fn(),
	setPrizeOfChallenge: vi.fn(),
	setRowDials: vi.fn(),
}));
vi.mock("@/challenge/compose-challenge.functions", () => server);
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const challengeId = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

/** the hook under a router, which is what `useServerFn` and the re-read both need */
async function mount() {
	const held = { actions: null as ChallengeComposerActions | null };
	const root = createRootRoute({
		component: () => {
			held.actions = useChallengeActions(challengeId);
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

beforeEach(() => {
	server.setFirstDaysOfChallenge.mockReset();
});

it("sets the first days from coded on the challenge and re-reads it", async () => {
	server.setFirstDaysOfChallenge.mockResolvedValue({ ok: true });
	const { actions, invalidate } = await mount();

	expect(await actions.onSetFirstDays(30)).toEqual({ ok: true });
	expect(server.setFirstDaysOfChallenge).toHaveBeenCalledWith({
		data: { challengeId, days: 30 },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("clears the window by sending null", async () => {
	server.setFirstDaysOfChallenge.mockResolvedValue({ ok: true });
	const { actions } = await mount();

	await actions.onSetFirstDays(null);
	expect(server.setFirstDaysOfChallenge).toHaveBeenCalledWith({
		data: { challengeId, days: null },
	});
});

it("hands back a refusal as it came and leaves the challenge unread", async () => {
	const refused = { ok: false, reason: "unknown_challenge" };
	server.setFirstDaysOfChallenge.mockResolvedValue(refused);
	const { actions, invalidate } = await mount();

	expect(await actions.onSetFirstDays(30)).toEqual(refused);
	expect(invalidate).not.toHaveBeenCalled();
});

it("sends a row's variants and rule whole on add and edit", async () => {
	server.addRowToChallenge.mockResolvedValue({ ok: true, id: "row-new" });
	server.setRowDials.mockResolvedValue({ ok: true });
	const { actions } = await mount();
	const dials = { pointsEach: 1, forEveryN: 5, dailyCap: null, totalCap: null };
	const rule = { countDays: true, minApi: null };

	await actions.onAddRow({
		base: { activityTypeId: "post", variantIds: ["fb-wall", "branding"] },
		...dials,
		rule,
		client: null,
	});
	expect(server.addRowToChallenge).toHaveBeenCalledWith({
		data: {
			challengeId,
			base: { activityTypeId: "post", variantIds: ["fb-wall", "branding"] },
			...dials,
			rule,
			client: null,
		},
	});

	await actions.onEditRow("row-1", {
		...dials,
		variantIds: ["fb-wall", "branding"],
		rule,
	});
	expect(server.setRowDials).toHaveBeenCalledWith({
		data: {
			rowId: "row-1",
			...dials,
			variantIds: ["fb-wall", "branding"],
			rule,
		},
	});
});

/** the new challenge's write under a router, its navigation spied on */
async function mountStart() {
	const held = {
		start: null as ReturnType<typeof useStartChallengeFrom> | null,
	};
	const root = createRootRoute({
		component: () => {
			held.start = useStartChallengeFrom();
			return null;
		},
	});
	const router = createRouter({
		routeTree: root,
		history: createMemoryHistory({ initialEntries: ["/challenges"] }),
	});
	const navigate = vi.spyOn(router, "navigate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	await waitFor(() => {
		if (held.start === null) throw new Error("the hook never ran");
	});
	const start = held.start;
	if (start === null) throw new Error("the hook never ran");
	return { start, navigate };
}

const fromPoster = {
	source: { preset: "running-man" as const },
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-15",
};

it("starts a challenge from a poster and goes to its composer when nothing was left out", async () => {
	server.addChallengeFrom.mockReset();
	const made = { ok: true, id: challengeId, skipped: [] };
	server.addChallengeFrom.mockResolvedValue(made);
	const { start, navigate } = await mountStart();

	expect(await start(fromPoster)).toEqual(made);
	expect(server.addChallengeFrom).toHaveBeenCalledWith({ data: fromPoster });
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			to: "/challenges/$challengeId/compose",
			params: { challengeId },
		}),
	);
	expect(toast.success).toHaveBeenCalledWith("“April Running Man” created.");
});

it("stays with the lines it skipped, and with a refusal, for the screen to word", async () => {
	server.addChallengeFrom.mockReset();
	const skipped = {
		ok: true,
		id: challengeId,
		skipped: [{ name: "FB story", reason: "unknown_variant" }],
	};
	const refused = { ok: false, reason: "agent_seat" };
	server.addChallengeFrom
		.mockResolvedValueOnce(skipped)
		.mockResolvedValueOnce(refused);
	const { start, navigate } = await mountStart();
	toast.success.mockClear();
	expect(await start(fromPoster)).toEqual(skipped);
	expect(await start(fromPoster)).toEqual(refused);
	expect(navigate).not.toHaveBeenCalled();
	expect(toast.success).not.toHaveBeenCalled();
});

/**
 * the delete under the list and the challenge page it is made from, the list's loader counting its
 * reads so a navigation that shows the cached list is told apart from one that read it again
 */
async function mountDelete() {
	const held = { remove: null as ReturnType<typeof useDeleteChallenge> | null };
	let listReads = 0;
	const root = createRootRoute();
	const list = createRoute({
		getParentRoute: () => root,
		path: "/challenges",
		// a read after the first takes a moment, as d1 does, so a list shown before it lands is seen
		loader: async () => {
			const read = ++listReads;
			if (read > 1) await new Promise((done) => setTimeout(done, 50));
			return read;
		},
	});
	const page = createRoute({
		getParentRoute: () => root,
		path: "/challenges/$challengeId",
		component: () => {
			held.remove = useDeleteChallenge(challengeId);
			return null;
		},
	});
	const router = createRouter({
		routeTree: root.addChildren([list, page]),
		history: createMemoryHistory({ initialEntries: ["/challenges"] }),
	});
	render(<RouterProvider router={router} />);
	await waitFor(() => expect(listReads).toBe(1));
	await router.navigate({
		to: "/challenges/$challengeId",
		params: { challengeId },
	});
	await waitFor(() => {
		if (held.remove === null) throw new Error("the hook never ran");
	});
	const remove = held.remove;
	if (remove === null) throw new Error("the hook never ran");
	// the leaf match, which is the list once the delete has landed there
	const listShown = () => router.state.matches.at(-1)?.loaderData;
	return { remove, router, listShown };
}

it("deletes the challenge and lands on the list read again, not the one held from before", async () => {
	server.removeChallenge.mockReset();
	server.removeChallenge.mockResolvedValue({ ok: true });
	const { remove, router, listShown } = await mountDelete();

	expect(await remove()).toEqual({ ok: true });
	expect(server.removeChallenge).toHaveBeenCalledWith({
		data: { challengeId },
	});
	expect(router.state.location.pathname).toBe("/challenges");
	expect(listShown()).toBe(2);
});

it("leaves the deleted challenge out of the way back", async () => {
	server.removeChallenge.mockReset();
	server.removeChallenge.mockResolvedValue({ ok: true });
	const { remove, router } = await mountDelete();

	await remove();
	router.history.back();
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/challenges"),
	);
	expect(router.history.location.pathname).toBe("/challenges");
});

it("stays on the challenge with a refusal, for the screen to word", async () => {
	server.removeChallenge.mockReset();
	const refused = { ok: false, reason: "unknown_challenge" };
	server.removeChallenge.mockResolvedValue(refused);
	const { remove, router } = await mountDelete();

	expect(await remove()).toEqual(refused);
	expect(router.state.location.pathname).toBe(`/challenges/${challengeId}`);
});
