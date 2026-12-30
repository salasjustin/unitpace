// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { CrumbTrail } from "./crumb-trail";

const trail = (
	<CrumbTrail back={<a href="/team">Team</a>} current="Teresita Fajardo" />
);

describe("CrumbTrail", () => {
	it("keeps the caller's link, and its destination, as the crumb back", () => {
		render(trail);
		expect(screen.getByRole("link", { name: "Team" })).toHaveAttribute(
			"href",
			"/team",
		);
	});

	it("names the page you are on, and leaves it nowhere to go", () => {
		render(trail);
		const current = screen.getByText("Teresita Fajardo");
		expect(current).toHaveAttribute("aria-current", "page");
		expect(current).not.toHaveAttribute("href");
	});

	it("reads back first, then here", () => {
		render(trail);
		expect(
			screen.getByRole("navigation", { name: "breadcrumb" }),
		).toHaveTextContent("Team/Teresita Fajardo");
	});

	it("heads the page with the crumb you are on, and nothing else", () => {
		render(trail);
		const heading = screen.getByRole("heading", { level: 1 });
		expect(heading).toHaveTextContent(/^Teresita Fajardo$/);
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByRole(
				"heading",
			),
		).toBe(heading);
		// nobody lands focus on it here, so it stays out of reach of a click too
		expect(heading).not.toHaveAttribute("tabindex");
	});

	it("announces its heading as a heading, not a dimmed link", () => {
		render(trail);
		expect(screen.queryByRole("link", { name: "Teresita Fajardo" })).toBeNull();
		expect(screen.getByText("Teresita Fajardo")).not.toHaveAttribute(
			"aria-disabled",
		);
	});

	it("hands its heading to a caller that lands focus there, out of the tab order", () => {
		const headingRef = createRef<HTMLHeadingElement>();
		render(
			<CrumbTrail
				back={<a href="/team">Team</a>}
				current="Teresita Fajardo"
				headingRef={headingRef}
			/>,
		);
		expect(headingRef.current).toBe(
			screen.getByRole("heading", { level: 1, name: "Teresita Fajardo" }),
		);
		expect(headingRef.current).toHaveAttribute("tabindex", "-1");
	});

	it("draws no row around the trail when nothing acts on the page", () => {
		const { container } = render(trail);
		expect(container.firstElementChild).toBe(
			screen.getByRole("navigation", { name: "breadcrumb" }),
		);
	});

	it("shares its row with the page's actions, the crumb still the only heading", () => {
		render(
			<CrumbTrail
				actions={<button type="button">Delete</button>}
				back={<a href="/team">Team</a>}
				className="mt-2"
				current="Teresita Fajardo"
			/>,
		);
		const nav = screen.getByRole("navigation", { name: "breadcrumb" });
		const row = nav.parentElement as HTMLElement;
		expect(row).toHaveClass("justify-between", "mt-2");
		expect(row.lastElementChild).toBe(
			screen.getByRole("button", { name: "Delete" }),
		);
		expect(screen.getAllByRole("heading")).toHaveLength(1);
	});
});
