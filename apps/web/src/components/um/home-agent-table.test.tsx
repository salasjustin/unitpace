// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type {
	ActivityAgentRow,
	ActivitySpan,
} from "@/home/activity-span.server";
import { NOTHING_LOGGED } from "@/home/sales-funnel";
import { HomeAgentTable } from "./home-agent-table";

const row = (
	name: string,
	place: number,
	over: Partial<ActivityAgentRow> = {},
): ActivityAgentRow => ({
	agentCode: `code-${name}`,
	name,
	counts: NOTHING_LOGGED,
	place,
	crown: null,
	tied: false,
	rankValue: 0,
	...over,
});

const ranked = [
	row("Katrina Peralta", 1, {
		crown: 1,
		counts: { ...NOTHING_LOGGED, approached: 40, closed: 6 },
	}),
	row("Mia Tan", 2, { crown: 2, tied: true }),
	row("Enrico Bacani", 2, { crown: 2, tied: true }),
	row("Dante Ramos", 4),
	row("Lea Santos", 5),
];

const activity = (over: Partial<ActivitySpan> = {}): ActivitySpan => ({
	span: { start: "2025-11-03", end: "2026-09-22" },
	rows: ranked,
	unit: { approached: 412, presented: 118, closed: 76, submitted: 12 },
	...over,
});

/** each body row's header: the avatar's initials, the name, and the place a crown reads out */
const bodyNames = () =>
	within(screen.getAllByRole("rowgroup")[1] as HTMLElement)
		.getAllByRole("row")
		.map((r) => within(r).queryAllByRole("rowheader")[0]?.textContent);

describe("HomeAgentTable", () => {
	it("heads the agent and the four logged steps, with no appointment and no referral", () => {
		render(<HomeAgentTable activity={activity()} />);
		expect(
			screen.getAllByRole("columnheader").map((h) => h.textContent),
		).toEqual(["Agent", "Approached", "Presented", "Closed", "Submitted"]);
	});

	it("shows the top 3 in the given order, crowns on crowned rows only", () => {
		render(<HomeAgentTable activity={activity()} />);
		expect(bodyNames().slice(0, 3)).toEqual([
			"KPKatrina Peralta1st",
			"MTMia Tan2nd, tied",
			"EBEnrico Bacani2nd, tied",
		]);
		expect(screen.queryByText("Dante Ramos")).toBeNull();
		expect(
			screen.getByRole("row", { name: /Katrina Peralta/ }),
		).toHaveTextContent("Katrina Peralta1st4006");
	});

	it("opens the rest behind +N more agents, and closes back to the top 3", async () => {
		const user = userEvent.setup();
		render(<HomeAgentTable activity={activity()} />);
		const table = screen.getByRole("table", { name: "Unit activity" });
		const toggle = screen.getByRole("button", { name: "+2 more agents" });
		expect(toggle).toHaveAttribute("aria-expanded", "false");
		expect(toggle).toHaveAttribute("aria-controls", table.id);

		await user.click(toggle);
		expect(toggle).toHaveAttribute("aria-expanded", "true");
		expect(toggle).toHaveTextContent("Show top 3");
		const dante = screen.getByRole("row", { name: /Dante Ramos/ });
		expect(dante).toBeVisible();
		expect(dante.querySelector("svg")).toBeNull();
		expect(screen.getByText("Lea Santos")).toBeVisible();

		await user.click(toggle);
		expect(toggle).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByText("Dante Ramos")).toBeNull();
	});

	it("counts a single hidden agent in the singular", () => {
		render(
			<HomeAgentTable activity={activity({ rows: ranked.slice(0, 4) })} />,
		);
		expect(screen.getByRole("button", { name: "+1 more agent" })).toBeVisible();
	});

	it("heads each row with its agent and the footer with the unit", () => {
		render(<HomeAgentTable activity={activity()} />);
		expect(screen.getAllByRole("rowheader").map((h) => h.textContent)).toEqual([
			"KPKatrina Peralta1st",
			expect.stringContaining("Mia Tan"),
			expect.stringContaining("Enrico Bacani"),
			"The unit",
		]);
	});

	it("puts the scrolling table in the tab order under its own name", () => {
		render(<HomeAgentTable activity={activity()} />);
		expect(
			screen.getByRole("region", { name: "Unit activity table" }),
		).toHaveAttribute("tabindex", "0");
	});

	it("draws no toggle with 3 rows or fewer", () => {
		render(
			<HomeAgentTable activity={activity({ rows: ranked.slice(0, 3) })} />,
		);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByText("Enrico Bacani")).toBeVisible();
	});

	it("sums the unit's four steps in the footer", () => {
		render(<HomeAgentTable activity={activity()} />);
		expect(screen.getByRole("row", { name: /The unit/ })).toHaveTextContent(
			"The unit4121187612",
		);
	});

	it("keeps the header and says so where nobody is on the table", () => {
		render(
			<HomeAgentTable
				activity={activity({ rows: [], unit: NOTHING_LOGGED })}
			/>,
		);
		expect(screen.getAllByRole("columnheader")).toHaveLength(5);
		expect(screen.getByText("No agents to show yet.")).toBeVisible();
		expect(screen.queryByText("The unit")).toBeNull();
		expect(screen.queryByRole("button")).toBeNull();
	});
	describe("with a marked agent", () => {
		const seven = [...ranked, row("Paolo Cruz", 6), row("Rina Dizon", 7)];

		it("styles the marked row as the viewer row and says so to assistive tech", () => {
			render(
				<HomeAgentTable activity={activity()} markedAgentCode="code-Mia Tan" />,
			);
			const marked = screen.getByRole("row", { name: /Mia Tan/ });
			expect(marked).toHaveAttribute("aria-current", "true");
			expect(marked).toHaveClass("bg-(--surface-muted)");
			expect(
				screen.getByRole("row", { name: /Katrina Peralta/ }),
			).not.toHaveAttribute("aria-current");
		});

		it("keeps a marked agent past the top 3 under them while collapsed, counted out of +N", async () => {
			const user = userEvent.setup();
			render(
				<HomeAgentTable
					activity={activity({ rows: seven })}
					markedAgentCode="code-Rina Dizon"
				/>,
			);
			expect(bodyNames()).toEqual([
				expect.stringContaining("Katrina Peralta"),
				expect.stringContaining("Mia Tan"),
				expect.stringContaining("Enrico Bacani"),
				expect.stringContaining("Rina Dizon"),
				undefined,
			]);
			expect(screen.getByRole("row", { name: /Rina Dizon/ })).toHaveAttribute(
				"aria-current",
				"true",
			);

			await user.click(screen.getByRole("button", { name: "+3 more agents" }));
			expect(bodyNames().slice(0, 7)).toEqual(
				seven.map((r) => expect.stringContaining(r.name ?? "")),
			);
		});

		it("adds no row and keeps +N whole when the marked agent is in the top 3", () => {
			render(
				<HomeAgentTable
					activity={activity({ rows: seven })}
					markedAgentCode="code-Katrina Peralta"
				/>,
			);
			expect(bodyNames()).toHaveLength(4);
			expect(
				screen.getByRole("button", { name: "+4 more agents" }),
			).toBeVisible();
		});

		it("marks nothing without the prop", () => {
			const { container } = render(
				<HomeAgentTable activity={activity({ rows: seven })} />,
			);
			expect(container.querySelector("[aria-current]")).toBeNull();
			expect(
				screen.getByRole("button", { name: "+4 more agents" }),
			).toBeVisible();
		});
	});
});
