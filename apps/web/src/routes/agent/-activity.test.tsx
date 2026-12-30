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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
	HistoryEvent,
	HistoryEventDay,
	HistoryScreen,
} from "@/activity/activity-history.server";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { Route } from "./activity";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({
	getMyActivity: vi.fn(),
	getMyHistory: vi.fn(),
	correctMyActivity: vi.fn(),
	removeMyActivity: vi.fn(),
}));
vi.mock("@/agent/agent.functions", () => ({
	getMyActivity: server.getMyActivity,
}));
vi.mock("@/activity/activity.functions", () => ({
	getMyHistory: server.getMyHistory,
	correctMyActivity: server.correctMyActivity,
	removeMyActivity: server.removeMyActivity,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const TODAY = "2026-09-24";
const VIEWER = "0012345";

const CHALLENGE: RunningChallenge = {
	id: "5d7e2a10-3c4b-4f61-8a92-1b0c6e4f7d38",
	title: "September Running Man",
	startDate: "2026-09-01",
	endDate: "2026-09-30",
	goal: null,
	prize: null,
	firstDaysFromCoded: null,
	members: [{ agentCode: VIEWER, name: "Alex Reyes", points: 12 }],
};

const LOGGABLE: CatalogueCategory[] = [
	{
		id: "advertisement",
		name: "Advertisement",
		activities: [
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: "where",
						variants: [
							{ id: "fb-wall", name: "FB wall", defaultPoints: null },
							{ id: "fb-story", name: "FB story", defaultPoints: null },
						],
					},
				],
			},
		],
	},
];

/** the agent's own post: the line a correction restates and a removal takes off */
const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
	activityIds: ["post-1"],
	time: "11:30",
	what: {
		activityTypeId: "post",
		activityName: "Post",
		variantNames: ["FB wall"],
	},
	cause: { by: "agent" },
	helper: null,
	correctable: true,
	removable: true,
	...over,
});

const screenOf = (
	days: HistoryEventDay[],
	nextCursor: string | null = null,
): HistoryScreen => ({
	page: { days, nextCursor },
	today: TODAY,
	loggable: LOGGABLE,
});

/**
 * one store behind both reads: the loader's first page, challenges riding with it, and every page
 * Show earlier days asks for after it
 */
function serve(
	read: (before?: string) => HistoryScreen,
	challenges: RunningChallenge[] = [],
) {
	server.getMyActivity.mockImplementation(async () => ({
		...read(),
		agentCode: VIEWER,
		challenges,
	}));
	server.getMyHistory.mockImplementation(
		async ({ data }: { data: { before?: string } }) => read(data.before),
	);
}

// the toasts are module-scope mocks the runner does not reset on its own, and two tests below read
// them as not having been called
beforeEach(() => {
	vi.resetAllMocks();
});

function mount() {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader");
	const root = createRootRoute({ component: Outlet });
	// the file route's own id, so its `Route.useLoaderData()` finds this match
	const history = createRoute({
		getParentRoute: () => root,
		path: "/agent/activity",
		// the file route's loader reads nothing off its context; its own typing names its real parent
		loader: () => loader({} as never),
		component: Route.options.component,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([history]),
				history: createMemoryHistory({ initialEntries: ["/agent/activity"] }),
			})}
		/>,
	);
}

describe("/agent/activity", () => {
	it("lists today's own events, the day headed as the day it is", async () => {
		serve(() => screenOf([{ date: TODAY, events: [event()] }]));

		mount();

		expect(await screen.findByRole("heading", { level: 2 })).toHaveTextContent(
			"Today, Thu 24 Sep",
		);
		expect(screen.getByRole("button", { name: /Post/ })).toBeInTheDocument();
		// the first page rides the loader's one call; the pager is for the pages under it
		expect(server.getMyActivity).toHaveBeenCalledOnce();
		expect(server.getMyHistory).not.toHaveBeenCalled();
	});

	it("draws the running challenges with the viewer's own code, each line linking to its page", async () => {
		serve(() => screenOf([{ date: TODAY, events: [event()] }]), [CHALLENGE]);

		mount();

		expect(
			await screen.findByRole("link", { name: new RegExp(CHALLENGE.title) }),
		).toHaveAttribute("href", `/agent/challenges/${CHALLENGE.id}`);
	});

	it("links a client's line to that client's page", async () => {
		serve(() =>
			screenOf([
				{
					date: TODAY,
					events: [
						event({
							what: {
								funnelStep: "presented",
								purpose: null,
								clientAlias: "Dr. Mango",
								clientId: "c1",
							},
							correctable: false,
							removable: false,
						}),
					],
				},
			]),
		);

		mount();

		expect(
			await screen.findByRole("link", { name: /Dr\. Mango/ }),
		).toHaveAttribute("href", "/agent/clients/c1");
	});

	it("adds the page it asked for under the days shown, and stops offering more", async () => {
		serve((before) =>
			before
				? screenOf([
						{
							date: "2026-09-22",
							events: [event({ activityIds: ["e-22"] })],
						},
					])
				: screenOf(
						[
							{
								date: "2026-09-23",
								events: [event({ activityIds: ["e-23"] })],
							},
						],
						"2026-09-23",
					),
		);
		mount();
		const user = userEvent.setup();

		await user.click(
			await screen.findByRole("button", { name: "Show earlier days" }),
		);

		await waitFor(() =>
			expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2),
		);
		expect(
			screen
				.getAllByRole("heading", { level: 2 })
				.map((day) => day.textContent),
		).toEqual(["Wed 23 Sep", "Tue 22 Sep"]);
		expect(server.getMyHistory).toHaveBeenLastCalledWith({
			data: { before: "2026-09-23" },
		});
		// the page that came back carries no cursor, so there is nothing left to ask for
		expect(
			screen.queryByRole("button", { name: "Show earlier days" }),
		).toBeNull();
	});

	it("re-reads the corrected line in place, the sheet reporting it by closing", async () => {
		const stored = { variantNames: ["FB wall"] };
		serve(() =>
			screenOf([
				{
					date: "2026-09-23",
					events: [
						event({
							what: {
								activityTypeId: "post",
								activityName: "Post",
								variantNames: stored.variantNames,
							},
						}),
					],
				},
			]),
		);
		server.correctMyActivity.mockImplementation(async () => {
			stored.variantNames = ["FB story"];
			return { ok: true, activity: { id: "post-1" } };
		});
		mount();
		const user = userEvent.setup();

		await user.click(await screen.findByRole("button", { name: /Post/ }));
		const sheet = within(screen.getByRole("dialog"));
		await user.click(sheet.getByRole("radio", { name: "FB story" }));
		await user.click(
			sheet.getByRole("button", { name: /Save the correction/ }),
		);

		expect(server.correctMyActivity).toHaveBeenCalledExactlyOnceWith({
			data: {
				activityId: "post-1",
				date: "2026-09-23",
				what: { activityTypeId: "post", variantIds: ["fb-story"] },
				helpedBy: undefined,
			},
		});
		// the persisted read, not a local patch: the line reads what the write left
		await waitFor(() => expect(screen.getByText("FB story")).toBeVisible());
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("takes the line off and re-reads, the toast reporting where the press has gone", async () => {
		const { toast } = await import("sonner");
		const stored = { events: [event()] };
		serve(() => screenOf([{ date: "2026-09-23", events: stored.events }]));
		server.removeMyActivity.mockImplementation(async () => {
			stored.events = [];
			return { ok: true };
		});
		mount();
		const user = userEvent.setup();

		await user.click(await screen.findByRole("button", { name: /Post/ }));
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Take it off",
			}),
		);

		expect(server.removeMyActivity).toHaveBeenCalledExactlyOnceWith({
			data: { activityId: "post-1" },
		});
		expect(toast.success).toHaveBeenCalledWith("Taken off.");
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: /Post/ })).toBeNull(),
		);
	});

	it("re-reads every page shown after a write, not the loader's first one alone", async () => {
		serve((before) =>
			before
				? screenOf([
						{
							date: "2026-09-22",
							events: [event({ activityIds: ["e-22"] })],
						},
					])
				: screenOf([{ date: "2026-09-23", events: [event()] }], "2026-09-23"),
		);
		server.removeMyActivity.mockResolvedValue({ ok: true });
		mount();
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Show earlier days" }),
		);
		await screen.findByRole("heading", { name: "Tue 22 Sep" });

		const day = within(screen.getByRole("region", { name: "Wed 23 Sep" }));
		await user.click(day.getByRole("button", { name: /Post/ }));
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Take it off",
			}),
		);

		const asked = (before?: string) =>
			server.getMyHistory.mock.calls.filter(
				(call) => call[0]?.data?.before === before,
			).length;
		// the page the agent asked for is read again: the grace days can leave a correctable event
		// on it, and its line would otherwise still read what the write replaced
		await waitFor(() => expect(asked("2026-09-23")).toBe(2));
		expect(server.getMyActivity).toHaveBeenCalledTimes(2);
	});

	it("leaves a dead session's correction to the sign-in navigation, wording nothing", async () => {
		serve(() => screenOf([{ date: "2026-09-23", events: [event()] }]));
		// an expired session is answered by `useServerFn` with a navigation, not with an outcome
		server.correctMyActivity.mockResolvedValue(undefined);
		mount();
		const user = userEvent.setup();

		await user.click(await screen.findByRole("button", { name: /Post/ }));
		const sheet = within(screen.getByRole("dialog"));
		await user.click(sheet.getByRole("radio", { name: "FB story" }));
		await user.click(
			sheet.getByRole("button", { name: /Save the correction/ }),
		);

		// the press stays pending on the screen already leaving, rather than wording a refusal
		expect(sheet.getByRole("button", { name: "Saving…" })).toHaveAttribute(
			"aria-busy",
			"true",
		);
		expect(sheet.queryByText("That didn't save. Try again.")).toBeNull();
		expect(server.getMyActivity).toHaveBeenCalledTimes(1);
	});

	it("leaves a dead session's removal to the same navigation, toasting nothing", async () => {
		const { toast } = await import("sonner");
		serve(() => screenOf([{ date: "2026-09-23", events: [event()] }]));
		server.removeMyActivity.mockResolvedValue(undefined);
		mount();
		const user = userEvent.setup();

		await user.click(await screen.findByRole("button", { name: /Post/ }));
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Take it off",
			}),
		);

		expect(toast.error).not.toHaveBeenCalled();
		expect(toast.success).not.toHaveBeenCalled();
		expect(server.getMyActivity).toHaveBeenCalledTimes(1);
	});

	it("draws the seat's own state where the read answers no page at all", async () => {
		serve(() => ({ page: null, today: TODAY, loggable: [] }));

		mount();

		expect(
			await screen.findByText("There are no events to show on this seat."),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Show earlier days" }),
		).toBeNull();
	});

	it("draws a day the re-read pulled up once, however many pages now carry it", async () => {
		const gone = { day23: false };
		const day22 = {
			date: "2026-09-22",
			events: [event({ activityIds: ["e-22"] })],
		};
		serve((before) =>
			before || gone.day23
				? screenOf([day22])
				: screenOf([{ date: "2026-09-23", events: [event()] }], "2026-09-23"),
		);
		server.removeMyActivity.mockImplementation(async () => {
			gone.day23 = true;
			return { ok: true };
		});
		mount();
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Show earlier days" }),
		);
		await screen.findByRole("heading", { name: "Tue 22 Sep" });

		const day = within(screen.getByRole("region", { name: "Wed 23 Sep" }));
		await user.click(day.getByRole("button", { name: /Post/ }));
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Take it off",
			}),
		);

		// the emptied day is gone and the page under it pulled its own day up, which both pages
		// now carry: one date is one day, whoever answered it
		await waitFor(() =>
			expect(screen.queryByRole("heading", { name: "Wed 23 Sep" })).toBeNull(),
		);
		expect(screen.getAllByRole("heading", { name: "Tue 22 Sep" })).toHaveLength(
			1,
		);
	});
});
