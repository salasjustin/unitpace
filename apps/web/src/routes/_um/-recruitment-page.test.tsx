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
import { act, screen as dom, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { expect, it, vi } from "vitest";
import type { AddRecruitProps } from "@/components/recruit/add-recruit";
import type { RecruitListProps } from "@/components/recruit/recruit-list";
import type { RecruitmentActivityScreenProps } from "@/components/um/recruitment-activity-screen";
import type { RecruitmentPage } from "@/home/activities.server";
import type { RecruitRow } from "@/recruit/recruit-record.server";
import { Route } from "./recruitment.index";

// the endpoint resolves bindings `cloudflare:workers` refuses a test; the loader is stood in below
vi.mock("@/home/activities.functions", () => ({}));
const server = vi.hoisted(() => ({ addRecruitByHand: vi.fn() }));
vi.mock("@/recruit/recruit-record.functions", () => server);

// the screens stand in for themselves: what they draw is their own tests'
const drawn = vi.hoisted(() => ({
	funnel: null as RecruitmentActivityScreenProps | null,
	list: null as RecruitListProps | null,
}));
vi.mock("@/components/um/recruitment-activity-screen", () => ({
	RecruitmentActivityScreen: (props: RecruitmentActivityScreenProps) => {
		drawn.funnel = props;
		return props.filter;
	},
}));
vi.mock("@/components/recruit/recruit-list", () => ({
	RecruitList: (props: RecruitListProps) => {
		drawn.list = props;
		return null;
	},
}));

const MIA = "70106992";
const choices = [
	{ agentCode: "70180023", name: "SANDOVAL, ALEX" },
	{ agentCode: MIA, name: "TAN, MIA" },
];
const miasRecruits = [{ id: "recruit-1" }] as unknown as RecruitRow[];
const unitRecruits = [
	{ id: "recruit-1" },
	{ id: "recruit-2" },
] as unknown as RecruitRow[];

/** the read as the endpoint answers it: narrowed only to a code the unit carries */
function readFor(deps: { agent?: string }): RecruitmentPage {
	const narrowed = deps.agent === MIA;
	return {
		date: "2026-09-16",
		recruitment: {
			month: "2026-09",
			groups: [],
			items: [],
			tinAndSss: 0,
		},
		choices,
		agent: narrowed ? MIA : null,
		recruits: narrowed ? miasRecruits : unitRecruits,
	};
}

async function mount(url: string) {
	drawn.funnel = null;
	drawn.list = null;
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({ getParentRoute: () => root, id: "_um" });
	const recruitment = createRoute({
		getParentRoute: () => um,
		path: "/recruitment/",
		validateSearch: Route.options.validateSearch,
		loaderDeps: ({ search }) => search,
		loader: ({ deps }) => readFor(deps),
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([um.addChildren([recruitment])]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	const props = await waitFor(() => {
		if (drawn.funnel === null || drawn.list === null) {
			throw new Error("Recruitment has not mounted");
		}
		return { funnel: drawn.funnel, list: drawn.list };
	});
	return { ...props, router };
}

it("draws the named agent's recruits, the filter naming them", async () => {
	const { funnel, list } = await mount(`/recruitment?agent=${MIA}`);

	expect(list.recruits).toBe(miasRecruits);
	expect(list.showInviter).toBe(false);
	expect(funnel.recruitment.recruitment.month).toBe("2026-09");
	expect(dom.getByRole("button", { name: "Agent: TAN, MIA" })).toBeTruthy();
});

it("keeps the agent when the month changes", async () => {
	const { funnel, router } = await mount(`/recruitment?agent=${MIA}`);

	act(() => {
		funnel.onRecruitMonth("2026-08");
	});

	await waitFor(() =>
		expect(router.state.location.search).toEqual({
			recruitMonth: "2026-08",
			agent: MIA,
		}),
	);
});

it("clears the agent off the address, keeping the month", async () => {
	const { router } = await mount(
		`/recruitment?recruitMonth=2026-08&agent=${MIA}`,
	);

	await userEvent.click(
		dom.getByRole("button", { name: "Show the whole unit" }),
	);

	await waitFor(() =>
		expect(router.state.location.search).toEqual({ recruitMonth: "2026-08" }),
	);
});

it("draws the whole unit, the filter cleared, for a code the unit never carried", async () => {
	const { list } = await mount("/recruitment?agent=99999999");

	expect(list.recruits).toBe(unitRecruits);
	expect(list.showInviter).toBe(true);
	expect(dom.getByRole("button", { name: "Agent: Whole unit" })).toBeTruthy();
});

it("offers an add by hand over the unit's agents, re-reading the list once one lands", async () => {
	const added = { ok: true, recruitId: "recruit-3" };
	server.addRecruitByHand.mockResolvedValue(added);
	const { list, router } = await mount("/recruitment");
	const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	const add = (list.action as ReactElement<AddRecruitProps>).props;
	if (add.agents === undefined) throw new Error("expected the um's add");
	const entry = { name: "Rosa Lim", invitedBy: MIA };

	expect(add.agents).toBe(choices);
	await expect(add.onAdd(entry)).resolves.toEqual(added);

	expect(server.addRecruitByHand).toHaveBeenCalledWith({ data: entry });
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("leaves the list unread when the add is refused", async () => {
	const refused = { ok: false, reason: "delisted_agent" };
	server.addRecruitByHand.mockResolvedValue(refused);
	const { list, router } = await mount("/recruitment");
	const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	const add = (list.action as ReactElement<AddRecruitProps>).props;
	if (add.agents === undefined) throw new Error("expected the um's add");

	await expect(
		add.onAdd({ name: "Rosa Lim", invitedBy: MIA }),
	).resolves.toEqual(refused);
	expect(invalidate).not.toHaveBeenCalled();
});
