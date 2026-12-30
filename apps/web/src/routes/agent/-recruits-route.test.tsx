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
import { render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RecruitsPageProps } from "@/components/agent/recruits-page";
import type { MyRecruits } from "@/recruit/my-recruits.server";
import { Route } from "./recruits";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { page, getMyRecruits, addMyRecruitByHand, logMyTableTop } = vi.hoisted(
	() => {
		const page: MyRecruits = {
			joinUrl: "https://unit.example/join/q7Vd3kXw9fT2mLpA0bZrYs",
			qrUrl: "https://unit.example/join/q7Vd3kXw9fT2mLpA0bZrYs?via=qr",
			recruits: [
				{
					id: "recruit-jun",
					name: "Jun Dela Pena",
					email: "jun@example.test",
					onApp: true,
					signedIn: true,
					invitedBy: { agentCode: "71000001", name: "Divina Grace Espino" },
					via: "link",
					signedUpOn: "2026-09-16",
					examRoute: null,
					agentCode: null,
					codedOn: null,
					currentGroup: "application",
					nextItem: { id: "application-valid-id", name: "Proof of valid ID" },
					done: 2,
					total: 25,
					nowAt: { itemName: "Proof of valid ID", sessionOn: null },
				},
			],
		};
		return {
			page,
			getMyRecruits: vi.fn(async () => page as MyRecruits | null),
			addMyRecruitByHand: vi.fn(),
			logMyTableTop: vi.fn(),
		};
	},
);
vi.mock("@/recruit/recruit.functions", () => ({
	getMyRecruits,
	addMyRecruitByHand,
	logMyTableTop,
}));

// the page draws a qr in the browser; the route's part is what it hands the page
const screen = vi.hoisted(() => ({ props: null as RecruitsPageProps | null }));
vi.mock("@/components/agent/recruits-page", () => ({
	RecruitsPage: (props: RecruitsPageProps) => {
		screen.props = props;
		return null;
	},
}));

afterEach(() => {
	vi.useRealTimers();
});

const loader = () => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({} as never);
};

/** the route under the ids the real tree gives it, so its own hooks find their match */
function mount() {
	screen.props = null;
	const root = createRootRoute({ component: Outlet });
	const area = createRoute({
		getParentRoute: () => root,
		path: "/agent",
		component: Outlet,
	});
	const recruits = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => area as never,
		path: "/recruits",
		loader: Route.options.loader,
		component: Route.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([area.addChildren([recruits])]),
		history: createMemoryHistory({ initialEntries: ["/agent/recruits"] }),
	});
	const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();
	render(<RouterProvider router={router} />);
	return waitFor(() => {
		const mounted = screen.props;
		if (mounted === null) throw new Error("Recruits has not mounted");
		return { props: mounted, invalidate };
	});
}

it("hands the screen the agent's link and their recruits", async () => {
	await expect(loader()).resolves.toEqual(page);
});

it("mounts the page with its recruits and today's manila date", async () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	// 23:30 utc on the 23rd is already the 24th in manila
	vi.setSystemTime(new Date("2026-09-23T23:30:00Z"));

	const { props } = await mount();

	expect(props).toMatchObject({ ...page, today: "2026-09-24" });
});

it("answers a seat with no link to share with a not found, not an empty page", async () => {
	getMyRecruits.mockResolvedValueOnce(null);

	await expect(loader()).rejects.toMatchObject({ isNotFound: true });
});

it("adds a recruit by hand, re-reading the page once it lands", async () => {
	const added = { ok: true, recruitId: "recruit-rosa" };
	addMyRecruitByHand.mockResolvedValue(added);
	const { props, invalidate } = await mount();

	await expect(props.onAddRecruit({ name: "Rosa Lim" })).resolves.toEqual(
		added,
	);

	expect(addMyRecruitByHand).toHaveBeenCalledWith({
		data: { name: "Rosa Lim" },
	});
	expect(invalidate).toHaveBeenCalledTimes(1);
});

it("logs a table top, re-reading the page once it lands and not when refused", async () => {
	const entry = { recruitId: "recruit-jun", doneOn: "2026-09-20" };
	logMyTableTop.mockResolvedValueOnce({
		ok: true,
		completedGroup: "career-preview",
	});
	logMyTableTop.mockResolvedValueOnce({ ok: false, reason: "no_agent_code" });
	const { props, invalidate } = await mount();

	await props.onLogTableTop(entry);
	await expect(props.onLogTableTop(entry)).resolves.toEqual({
		ok: false,
		reason: "no_agent_code",
	});

	expect(logMyTableTop).toHaveBeenCalledWith({ data: entry });
	expect(invalidate).toHaveBeenCalledTimes(1);
});
