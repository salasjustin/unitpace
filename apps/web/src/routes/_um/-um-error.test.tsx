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
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { unit } from "@/unit";
import { Route } from "./route";

// the layout's guard resolves a binding `cloudflare:workers` refuses a test; what is under test is
// the boundary it hands its throw to, so the seat read never runs
vi.mock("@/auth/seats.functions", () => ({
	getSignedInSeat: async () => null,
}));

function mount(fail: () => never) {
	const root = createRootRoute({ component: Outlet });
	const umArea = createRoute({
		getParentRoute: () => root,
		id: "_um",
		loader: fail,
		errorComponent: Route.options.errorComponent,
		component: () => <Outlet />,
	});
	const umHome = createRoute({
		getParentRoute: () => umArea,
		path: "/",
		component: () => <p>Unit today</p>,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([umArea.addChildren([umHome])]),
				history: createMemoryHistory({ initialEntries: ["/"] }),
			})}
		/>,
	);
}

describe("the um area's error boundary", () => {
	it("keeps its own words for an agent who reached the um area", async () => {
		mount(() => {
			throw new Error("um-only");
		});

		expect(
			await screen.findByRole("heading", {
				name: "This page is for the unit manager",
			}),
		).toBeVisible();
		expect(screen.getByRole("link", { name: "Go to my home" })).toHaveAttribute(
			"href",
			"/agent",
		);
	});

	it("hands every other failure the app's error screen, framed as the refusal is", async () => {
		mount(() => {
			throw new Error("D1_ERROR: Network connection lost.");
		});

		expect(
			await screen.findByRole("heading", { name: "This page didn't load" }),
		).toBeVisible();
		expect(screen.getByText(unit.name)).toBeVisible();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
			"href",
			"/",
		);
		expect(document.body.textContent).not.toContain("D1_ERROR");
	});
});
