// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AppShell, type AppShellProps, type RenderLink } from "./app-shell";

const unitName = "North Unit";
const markSrc = "/icon-192.png";

const renderLink: RenderLink = ({ to, exact, children, ...props }) => (
	<a href={to} data-exact={exact} {...props}>
		{children}
	</a>
);

// spread rather than written out: biome reads a literal `role=` attribute as an aria role
const base = {
	view: "um",
	role: "um",
	currentPath: "/",
	unitName,
	unitMarkSrc: markSrc,
	user: { displayName: "Divina Grace Espino" },
	onSignOut: () => {},
	renderLink,
} satisfies Omit<AppShellProps, "children">;

const shell = (props: Partial<AppShellProps>) =>
	render(
		<AppShell {...base} {...props}>
			<p>Screen</p>
		</AppShell>,
	);

const markOf = (container: HTMLElement) =>
	container.querySelector<HTMLImageElement>(`img[src="${markSrc}"]`);

describe("AppShell brand", () => {
	it("draws the unit's mark as the served icon, not a letter", () => {
		const { container } = shell({});
		expect(markOf(container)).toBeInTheDocument();
	});

	it("names the unit once, leaving the mark out of the accessible name", () => {
		const { container } = shell({});
		expect(screen.getAllByRole("link", { name: unitName })).toHaveLength(1);
		expect(markOf(container)).toHaveAttribute("alt", "");
	});

	it("takes a um to Production from the mark", () => {
		shell({});
		expect(screen.getByRole("link", { name: unitName })).toHaveAttribute(
			"href",
			"/",
		);
	});

	it("names the unit alone beside the mark, with no product line", () => {
		shell({});
		expect(screen.getByRole("link", { name: unitName })).toHaveTextContent(
			/^North Unit$/,
		);
		expect(screen.queryByText(/performance system/i)).toBeNull();
	});

	it("leaves an agent's mark plain: the um area refuses her", () => {
		const { container } = shell({ view: "agent", role: "agent" });
		expect(markOf(container)).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: unitName })).toBeNull();
	});
});

describe("AppShell phone headers", () => {
	it("draws the mark beside the name a um's header already carries, and says nothing", () => {
		shell({});
		const header = screen
			.getByRole("button", { name: "Menu" })
			.closest("header");
		expect(header).toHaveTextContent(unitName);
		expect(header?.querySelector("img")).toHaveAttribute("alt", "");
		expect(screen.queryByRole("img", { name: unitName })).toBeNull();
	});

	it("names the mark in the tabs header, where no unit name stands beside it", () => {
		shell({ view: "agent", role: "agent" });
		const mark = screen.getByRole("img", { name: unitName });
		expect(mark).toHaveAttribute("src", markSrc);
		const header = mark.closest("header");
		if (!header) throw new Error("the mark sits outside any header");
		expect(within(header).getByRole("link", { name: "Profile" })).toBeVisible();
	});
});

describe("AppShell Admin group", () => {
	// the phone menu mounts its own Main nav only once opened
	const sideNav = () =>
		within(screen.getByRole("navigation", { name: "Main" }));
	const adminItems = [
		["Reports", "/update/reports"],
		["Persistency", "/update/persistency"],
		["Recruit requirements", "/update/requirements"],
		["Exam & briefing dates", "/update/dates"],
		["Custom data", "/update/custom-data"],
	];

	const expectAdminGroup = (scope: ReturnType<typeof within>) => {
		const heading = scope.getByText("Admin");
		expect(heading.closest("a")).toBeNull();
		expect(heading).not.toHaveAttribute("tabindex");
		const group = scope.getByRole("list", { name: "Admin" });
		const links = within(group).getAllByRole("link");
		expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual(
			adminItems,
		);
		expect(scope.queryByRole("link", { name: /^Update/ })).toBeNull();
	};

	it("heads the five items in the side nav with a label that is not a link", () => {
		shell({});
		expectAdminGroup(sideNav());
	});

	it("draws the same group in the phone menu", async () => {
		shell({});
		await userEvent.click(screen.getByRole("button", { name: "Menu" }));
		expectAdminGroup(within(screen.getByRole("dialog")));
	});

	it("marks the item on the current page, and only that one", () => {
		shell({ currentPath: "/update/persistency" });
		const group = within(sideNav().getByRole("list", { name: "Admin" }));
		expect(group.getByRole("link", { name: "Persistency" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(group.getByRole("link", { name: "Reports" })).not.toHaveAttribute(
			"aria-current",
		);
	});
});

describe("AppShell nav notices", () => {
	const notice = "Persistency not entered for August";
	const persistency = `Persistency, ${notice}`;
	// the phone menu mounts its own Main nav only once opened
	const sideNav = () =>
		within(screen.getByRole("navigation", { name: "Main" }));

	it("marks Persistency in the side nav, named after the item", () => {
		shell({ notices: { persistency: notice } });
		const link = sideNav().getByRole("link", { name: persistency });
		expect(link).toHaveAttribute("href", "/update/persistency");
		expect(sideNav().getAllByTitle(notice)).toHaveLength(1);
	});

	it("marks Persistency in the phone menu", async () => {
		shell({ notices: { persistency: notice } });
		await userEvent.click(screen.getByRole("button", { name: "Menu" }));
		const menu = within(screen.getByRole("dialog"));
		expect(menu.getByRole("link", { name: persistency })).toBeVisible();
		expect(menu.getAllByTitle(notice)).toHaveLength(1);
	});

	it("draws no mark without a notice", async () => {
		shell({});
		expect(sideNav().getByRole("link", { name: "Persistency" })).toBeVisible();
		await userEvent.click(screen.getByRole("button", { name: "Menu" }));
		expect(
			within(screen.getByRole("dialog")).getByRole("link", {
				name: "Persistency",
			}),
		).toBeVisible();
		expect(screen.queryByText("!")).toBeNull();
	});
});

describe("AppShell sign out", () => {
	// the sidebar comes first: an agent's tab bar is a second Main nav
	const sideNav = () => {
		const [sidebar] = screen.getAllByRole("navigation", { name: "Main" });
		if (!sidebar) throw new Error("no sidebar");
		return within(sidebar);
	};

	it.each([
		["agent", "agent"],
		["um", "um"],
	] as const)(
		"ends the %s sidebar with a Sign out press",
		async (view, role) => {
			const onSignOut = vi.fn();
			shell({ view, role, onSignOut });
			const items = sideNav().getAllByRole("listitem");
			const last = items[items.length - 1];
			if (!last) throw new Error("the sidebar has no items");
			const press = within(last).getByRole("button", { name: "Sign out" });
			await userEvent.click(press);
			expect(onSignOut).toHaveBeenCalledOnce();
		},
	);

	it("keeps Profile out of the sidebar and one Sign out on the page", () => {
		shell({ view: "agent", role: "agent" });
		expect(sideNav().queryByRole("link", { name: "Profile" })).toBeNull();
		expect(screen.getAllByRole("button", { name: "Sign out" })).toHaveLength(1);
	});
});
