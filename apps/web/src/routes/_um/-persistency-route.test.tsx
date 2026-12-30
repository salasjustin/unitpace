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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Route } from "./update.persistency";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const server = vi.hoisted(() => {
	const read = {
		month: {
			month: "2026-08",
			entries: [{ agentCode: "70180023", name: "SANDOVAL, ALEX", rate: null }],
			entered: 0,
			lastEdit: null,
		},
		months: ["2026-08"],
	};
	return {
		getPersistencyMonth: vi.fn(async () => read),
		savePersistency: vi.fn(async () => ({ ok: true })),
	};
});
vi.mock("@/carrier/persistency.functions", () => server);

it("re-reads the um layout's context after a save, so the persistency (!) can clear", async () => {
	const { loader, shouldReload } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader");
	if (typeof shouldReload !== "function") {
		throw new Error("expected a shouldReload");
	}
	// a pathless `_um` stands in for the layout, whose `beforeLoad` carries the count
	const layoutReads = vi.fn(() => ({}));
	const pageLoads = vi.fn(() => loader({} as never));
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({
		getParentRoute: () => root,
		id: "_um",
		beforeLoad: layoutReads,
		component: Outlet,
	});
	const persistency = createRoute({
		getParentRoute: () => um,
		path: "/update/persistency",
		loader: pageLoads,
		shouldReload: ({ cause }) => shouldReload({ cause } as never),
		component: Route.options.component,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([um.addChildren([persistency])]),
				history: createMemoryHistory({
					initialEntries: ["/update/persistency"],
				}),
			})}
		/>,
	);

	const user = userEvent.setup();
	await user.type(
		await screen.findByRole("textbox", { name: /SANDOVAL, ALEX/ }),
		"92",
	);
	const before = layoutReads.mock.calls.length;
	const loadsBefore = pageLoads.mock.calls.length;
	await user.click(screen.getByRole("button", { name: "Save rates" }));

	await waitFor(() => expect(server.savePersistency).toHaveBeenCalled());
	await waitFor(() =>
		expect(layoutReads.mock.calls.length).toBeGreaterThan(before),
	);
	// the save's own re-read covers the month on screen: the page's loader stays out of it
	expect(pageLoads).toHaveBeenCalledTimes(loadsBefore);
});
