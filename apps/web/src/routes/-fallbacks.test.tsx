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
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { unit } from "@/unit";
import {
	DefaultErrorScreen,
	DefaultNotFoundScreen,
	fallbackFrame,
} from "./-fallbacks";

describe("fallbackFrame", () => {
	it("sends an agent home to her own area", () => {
		expect(fallbackFrame("/agent/", "error").homePath).toBe("/agent");
	});

	it("sends a um home to the site root, which routes her on", () => {
		expect(fallbackFrame("/_um/team/", "error").homePath).toBe("/");
	});

	it("sends a recruit home to the recruit page, which draws no area frame", () => {
		for (const kind of ["error", "not-found"] as const) {
			expect(fallbackFrame("/recruit", kind)).toEqual({
				homePath: "/recruit",
				framed: false,
			});
		}
	});

	it("sends a visitor with no area home to the root too", () => {
		expect(fallbackFrame("__root__", "error").homePath).toBe("/");
	});

	it("leans on the area layout for a screen below it", () => {
		expect(fallbackFrame("/agent/production", "error").framed).toBe(true);
	});

	it("draws its own frame when the area layout is the screen that failed", () => {
		expect(fallbackFrame("/agent", "error").framed).toBe(false);
		expect(fallbackFrame("/_um", "error").framed).toBe(false);
	});

	it("keeps the area layout for an address it reached but could not match", () => {
		expect(fallbackFrame("/agent", "not-found")).toEqual({
			homePath: "/agent",
			framed: true,
		});
	});

	it("draws its own frame for an address that reached no area at all", () => {
		expect(fallbackFrame("__root__", "not-found").framed).toBe(false);
	});

	it("draws its own frame when the match is gone entirely", () => {
		expect(fallbackFrame(undefined, "error")).toEqual({
			homePath: "/",
			framed: false,
		});
	});
});

// the app's own shape, minus every module that reaches a cloudflare binding: a root with no layout,
// and one area layout that draws the nav the screens below it stand in
const today = async () => "Sales today";

function mount(
	initialPath: string,
	loadToday: () => Promise<string> = today,
	loadArea: () => Promise<unknown> = async () => null,
) {
	const root = createRootRoute({ component: Outlet });
	const agentArea = createRoute({
		getParentRoute: () => root,
		path: "/agent",
		loader: loadArea,
		component: () => (
			<div>
				<nav aria-label="Main" />
				<Outlet />
			</div>
		),
	});
	const agentHome = createRoute({
		getParentRoute: () => agentArea,
		path: "/",
		loader: loadToday,
		component: () => <p>{agentHome.useLoaderData()}</p>,
	});
	const router = createRouter({
		routeTree: root.addChildren([agentArea.addChildren([agentHome])]),
		history: createMemoryHistory({ initialEntries: [initialPath] }),
		defaultErrorComponent: DefaultErrorScreen,
		defaultNotFoundComponent: DefaultNotFoundScreen,
	});
	render(<RouterProvider router={router} />);
}

describe("an address the router can't match", () => {
	it("keeps the agent in her own shell, with a way back to it", async () => {
		mount("/agent/nowhere");

		expect(
			await screen.findByRole("heading", { name: "We can't find that page" }),
		).toBeVisible();
		expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
		// the layout's own header and <main> are already around it; a second pair would nest them
		expect(screen.queryByText(unit.name)).toBeNull();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
			"href",
			"/agent",
		);
	});

	it("draws its own frame at the root, where no layout ran", async () => {
		mount("/nowhere");

		expect(
			await screen.findByRole("heading", { name: "We can't find that page" }),
		).toBeVisible();
		expect(screen.getByText(unit.name)).toBeVisible();
		expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
			"href",
			"/",
		);
	});
});

describe("a read that fails", () => {
	it("says so on the screen it failed in, rather than in the router's own words", async () => {
		mount("/agent", async () => {
			throw new Error("D1_ERROR: Network connection lost.");
		});

		expect(
			await screen.findByRole("heading", { name: "This page didn't load" }),
		).toBeVisible();
		expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
		expect(screen.queryByText(unit.name)).toBeNull();
		expect(document.body.textContent).not.toContain("D1_ERROR");
	});

	it("draws its own frame when the layout itself is what failed", async () => {
		mount("/agent", today, async () => {
			throw new Error("dropped");
		});

		expect(
			await screen.findByRole("heading", { name: "This page didn't load" }),
		).toBeVisible();
		expect(screen.getByText(unit.name)).toBeVisible();
		expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
	});

	it("runs the read again on the retry press", async () => {
		const user = userEvent.setup();
		let offline = true;
		mount("/agent", async () => {
			if (offline) throw new Error("dropped");
			return "Sales today";
		});
		await screen.findByRole("button", { name: "Try again" });

		offline = false;
		await user.click(screen.getByRole("button", { name: "Try again" }));

		expect(await screen.findByText("Sales today")).toBeVisible();
	});
});
