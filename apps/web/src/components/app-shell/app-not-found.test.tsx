// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppNotFound } from "./app-not-found";
import { AppShell, type AppShellProps, type RenderLink } from "./app-shell";

const renderLink: RenderLink = ({ to, exact, children, ...props }) => (
	<a href={to} data-exact={exact} {...props}>
		{children}
	</a>
);

describe("AppNotFound", () => {
	it("says the page isn't there, and offers the only thing left to do", () => {
		render(<AppNotFound homePath="/agent" renderLink={renderLink} />);
		expect(
			screen.getByRole("heading", { name: "We can't find that page" }),
		).toBeVisible();
		expect(
			screen.getByText("The link may be old, or the address may be wrong."),
		).toBeVisible();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
			"href",
			"/agent",
		);
	});

	it("offers nothing to retry: there is nothing to load", () => {
		render(<AppNotFound homePath="/" renderLink={renderLink} />);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("reaches the way home by keyboard", async () => {
		const user = userEvent.setup();
		render(<AppNotFound homePath="/" renderLink={renderLink} />);
		await user.tab();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveFocus();
	});
});

describe("AppNotFound in the shell", () => {
	const shellProps = {
		view: "um",
		role: "um",
		currentPath: "/nope",
		unitName: "Bacolod North Unit of the Negros Occidental Agency Office",
		unitMarkSrc: "/icon-192.png",
		user: { displayName: "Divina Grace Espino" },
		onSignOut: () => {},
		renderLink,
	} satisfies Omit<AppShellProps, "children">;

	it("sits inside the shell, so a signed-in seat is not thrown out of the app", () => {
		render(
			<AppShell {...shellProps}>
				<AppNotFound homePath="/" renderLink={renderLink} />
			</AppShell>,
		);
		expect(
			screen.getByRole("heading", { name: "We can't find that page" }),
		).toBeVisible();
		expect(
			screen.getAllByRole("navigation", { name: "Main" }),
		).not.toHaveLength(0);
	});
});
