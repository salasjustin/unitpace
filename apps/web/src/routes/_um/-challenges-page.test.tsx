// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ChallengesListProps } from "@/components/challenge/challenges-list";
import { Route } from "./challenges.index";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	addChallenge: vi.fn(),
	addChallengeFrom: vi.fn(),
	getChallenges: vi.fn(async () => []),
	getPresets: vi.fn(async () => ({ posters: [], earlier: [] })),
}));
vi.mock("@/challenge/compose-challenge.functions", () => server);
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

// the list stands in for itself: the write it is handed is this test's
const screen = vi.hoisted(() => ({
	props: null as ChallengesListProps | null,
}));
vi.mock("@/components/challenge/challenges-list", () => ({
	ChallengesList: (props: ChallengesListProps) => {
		screen.props = props;
		return null;
	},
}));

const challengeId = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";
const values = {
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-30",
};

async function mount() {
	const root = createRootRoute();
	const list = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => root as never,
		path: "/challenges",
		loader: Route.options.loader,
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([list]),
		history: createMemoryHistory({ initialEntries: ["/challenges"] }),
	});
	// the composer is not in this tree: where the screen goes is the call, not a render
	const navigate = vi.spyOn(router, "navigate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	const props = await waitFor(() => {
		if (screen.props === null) throw new Error("the list never mounted");
		return screen.props;
	});
	return { props, navigate };
}

it("opens a new challenge's composer and says it was made", async () => {
	server.addChallenge.mockResolvedValue({ ok: true, id: challengeId });
	const { props, navigate } = await mount();

	await act(() => props.onCreate(values));

	expect(server.addChallenge).toHaveBeenCalledWith({ data: values });
	expect(navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			to: "/challenges/$challengeId/compose",
			params: { challengeId },
		}),
	);
	expect(toast.success).toHaveBeenCalledWith("“April Running Man” created.");
});

it("stays on the list and says nothing when the create is refused", async () => {
	toast.success.mockClear();
	server.addChallenge.mockResolvedValue({ ok: false, reason: "agent_seat" });
	const { props, navigate } = await mount();

	await act(() => props.onCreate(values));

	expect(navigate).not.toHaveBeenCalled();
	expect(toast.success).not.toHaveBeenCalled();
});
