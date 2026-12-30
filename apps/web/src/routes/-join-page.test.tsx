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
import { expect, it, vi } from "vitest";
import { Route } from "./join.$token";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
vi.mock("@/recruit/recruit.functions", () => ({
	getInvitation: async () => ({
		inviterName: "Divina Grace Espino",
		unitName: "North Unit",
	}),
}));
const signUpFromLanding = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("./-join-actions", () => ({ signUpFromLanding }));

/** the route under the id the real tree gives it, opened on `path` */
function open(path: string) {
	const root = createRootRoute({ component: Outlet });
	const join = createRoute({
		// cast: typegen types the real tree's ids as literals, which `createRoute` cannot reproduce
		getParentRoute: () => root as never,
		path: "/join/$token",
		validateSearch: Route.options.validateSearch,
		loader: Route.options.loader,
		component: Route.options.component,
	});
	render(
		<RouterProvider
			router={createRouter({
				routeTree: root.addChildren([join]),
				history: createMemoryHistory({ initialEntries: [path] }),
			})}
		/>,
	);
}

it.each([
	["/join/q7Vd3kXw9fT2mLpA0bZrYs?via=qr", "qr"],
	["/join/q7Vd3kXw9fT2mLpA0bZrYs", "link"],
])(
	"attributes a sign-up opened on %s to the link's token",
	async (path, via) => {
		const user = userEvent.setup();
		open(path);

		await user.click(await screen.findByRole("button", { name: "Start" }));
		await user.type(screen.getByLabelText("Full name"), "Jun Dela Peña");
		await user.type(screen.getByLabelText("Email"), "jun@example.test");
		await user.click(screen.getByRole("button", { name: "Sign up" }));

		expect(
			await screen.findByRole("heading", { name: "Check your email" }),
		).toBeInTheDocument();
		expect(signUpFromLanding).toHaveBeenLastCalledWith(
			{ token: "q7Vd3kXw9fT2mLpA0bZrYs", via },
			{ name: "Jun Dela Peña", email: "jun@example.test", facebook: null },
		);
	},
);
