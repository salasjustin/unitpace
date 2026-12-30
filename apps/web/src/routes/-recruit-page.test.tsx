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
import { expect, it, vi } from "vitest";
import { atExamFee } from "@/components/recruit/fixtures";
import { unit } from "@/unit";
import { Route } from "./recruit";

// the endpoints resolve the DB binding, which `cloudflare:workers` refuses to give a test
vi.mock("@/auth/recruits.functions", () => ({
	getSignedInRecruit: async () => ({
		recruit: {
			id: "user-jun",
			name: "Jun Dela Peña",
			email: "jun@example.test",
			invitedBy: "71000001",
			inviterName: "Divina Grace Espino",
			via: "link",
			facebook: "fb.com/jun",
		},
	}),
}));
vi.mock("@/auth/seats.functions", () => ({
	getSignedInSeat: async () => null,
}));
vi.mock("@/recruit/my-journey.functions", () => ({
	getMyJourney: async () => atExamFee,
}));

function open() {
	const root = createRootRoute({ component: Outlet });
	const recruit = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => root as never,
		path: "/recruit",
		beforeLoad: Route.options.beforeLoad,
		loader: Route.options.loader,
		component: Route.options.component,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([recruit]),
				history: createMemoryHistory({ initialEntries: ["/recruit"] }),
			})}
		/>,
	);
}

it("shows the signed-in recruit where they are under the unit's name, and never their name or inviter", async () => {
	open();
	await screen.findByRole("heading", { level: 1, name: "Where you are" });
	screen.getByText(unit.name);
	screen.getByRole("button", { name: "Sign out" });
	expect(document.body.textContent).not.toMatch(/Dela Peña|Divina|Espino/);
});
