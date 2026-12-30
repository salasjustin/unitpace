// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TeamMember, UnitTeam } from "@/team/members";
import { TeamTable } from "./team-table";

const member = (
	over: Partial<TeamMember> & { id: string; name: string },
): TeamMember => ({
	agentCode: "70100001",
	status: "active",
	joined: "2024-01-15",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: null,
	directs: [],
	...over,
});

const mia = member({
	id: "s4",
	name: "Mia Tan",
	agentCode: "70106921",
	joined: "2026-08-03",
});
const karina = member({
	id: "s3",
	name: "Karina Villamor",
	agentCode: "70106412",
	joined: "2024-11-18",
	directs: [mia],
});
const teresita = member({
	id: "s2",
	name: "Teresita Fajardo",
	agentCode: "70106114",
	joined: "2024-02-12",
	directs: [karina],
});
const divina = member({
	id: "s1",
	name: "Divina Grace Espino",
	agentCode: "70105843",
	joined: "2023-08-05",
});
const chona = member({
	id: "s5",
	name: "Chona Ramirez",
	agentCode: "70106879",
	status: "invited",
	joined: "2026-09-01",
	invitedOn: "2026-09-12",
});
const imelda = member({
	id: "agent:70106355",
	name: "Imelda Cruz",
	agentCode: "70106355",
	status: "no_seat",
	joined: "2025-03-04",
});

const team: UnitTeam = {
	directs: [divina, teresita, chona],
	manager: { name: "Alex Sandoval", agentCode: "70100000" },
};

function mount(over: Partial<UnitTeam> = {}) {
	const props = {
		team: { ...team, ...over },
		today: "2026-09-18",
		onOpenAgent: vi.fn(),
		onInviteAgent: vi.fn(),
	};
	render(<TeamTable {...props} />);
	return props;
}

const cellsOf = (name: RegExp) =>
	within(screen.getByRole("row", { name }))
		.getAllByRole("cell")
		.map((cell) => cell.textContent);

const namesOnScreen = () =>
	screen
		.getAllByRole("row")
		.slice(1)
		.map((row) => row.querySelectorAll("td")[0]?.textContent);

describe("TeamTable", () => {
	it("counts the whole downline on a row and reveals its directs when opened", async () => {
		const user = userEvent.setup();
		mount();

		const open = screen.getByRole("button", {
			name: "Show the 2 in Teresita Fajardo's downline",
		});
		expect(open).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByText("Karina Villamor")).not.toBeInTheDocument();

		await user.click(open);
		expect(screen.getByText("Karina Villamor")).toBeVisible();
		// one level at a time: karina's own row opens on its own control
		expect(screen.queryByText("Mia Tan")).not.toBeInTheDocument();

		await user.click(
			screen.getByRole("button", {
				name: "Show the 1 in Karina Villamor's downline",
			}),
		);
		expect(screen.getByText("Mia Tan")).toBeVisible();
	});

	it("leaves a leaf a plain zero with no control", () => {
		mount();
		expect(cellsOf(/Divina Grace Espino/)).toEqual([
			"DEDivina Grace Espino",
			"70105843",
			"Active",
			"5 Aug 20233yr",
			"0",
		]);
		expect(
			within(
				screen.getByRole("row", { name: /Divina Grace Espino/ }),
			).queryByRole("button", { name: /downline/ }),
		).not.toBeInTheDocument();
	});

	it("opens an imported code with no seat on its own page", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount({ directs: [divina, imelda] });
		expect(cellsOf(/Imelda Cruz/)).toEqual([
			"ICImelda Cruz",
			"70106355",
			"No invite yet",
			"4 Mar 20251yr",
			"0",
		]);

		await user.click(screen.getByRole("button", { name: "Imelda Cruz" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70106355");
	});

	it("opens the same code once a seat carries it", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount({
			directs: [{ ...imelda, id: "s9", status: "active" }],
		});

		await user.click(screen.getByRole("button", { name: "Imelda Cruz" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70106355");
	});

	it("makes the chip on a code with no seat the press that invites that person", async () => {
		const user = userEvent.setup();
		// a branch under the row: the press must not toggle it open on the way
		const { onInviteAgent } = mount({
			directs: [divina, { ...imelda, directs: [mia] }],
		});

		await user.click(
			screen.getByRole("button", { name: "Invite Imelda Cruz" }),
		);
		expect(onInviteAgent).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Imelda Cruz",
				agentCode: "70106355",
				joined: "2025-03-04",
			}),
		);
		expect(screen.queryByText("Mia Tan")).not.toBeInTheDocument();
	});

	it("leaves every other status a plain word", () => {
		mount();
		for (const label of ["Active", "Invite not opened"] as const)
			expect(screen.getAllByText(label)[0]?.tagName).toBe("SPAN");
		expect(
			screen.queryByRole("button", { name: /^Invite / }),
		).not.toBeInTheDocument();
	});

	it("draws an inert chip where the screen wires no invite", () => {
		render(
			<TeamTable
				onOpenAgent={vi.fn()}
				team={{ ...team, directs: [imelda] }}
				today="2026-09-18"
			/>,
		);
		expect(screen.getByText("No invite yet").tagName).toBe("SPAN");
		expect(
			screen.queryByRole("button", { name: "Invite Imelda Cruz" }),
		).not.toBeInTheDocument();
	});

	it("draws the screen's action right after the search field, in its row", () => {
		render(
			<TeamTable
				action={<button type="button">Invite</button>}
				onOpenAgent={vi.fn()}
				team={team}
				today="2026-09-18"
			/>,
		);
		const field = screen.getByRole("textbox", { name: "Search the team" });
		const wrapper = field.parentElement;
		expect(wrapper?.nextElementSibling).toBe(
			screen.getByRole("button", { name: "Invite" }),
		);
	});

	it("shows an unopened invite beside the day it was sent", () => {
		mount();
		expect(cellsOf(/Chona Ramirez/)).toEqual([
			"CRChona Ramirez",
			"70106879",
			"Invite not openedInvited 12 Sep",
			"1 Sep 20262wk",
			"0",
		]);
	});

	it("reads tenure in years, then months, then weeks", async () => {
		const user = userEvent.setup();
		mount();
		// 5 Aug 2023 and 1 Sep 2026 against today, with the months in between on a revealed row
		expect(screen.getByText("3yr")).toBeVisible();
		expect(screen.getByText("2wk")).toBeVisible();

		await user.click(
			screen.getByRole("button", {
				name: "Show the 2 in Teresita Fajardo's downline",
			}),
		);
		await user.click(
			screen.getByRole("button", {
				name: "Show the 1 in Karina Villamor's downline",
			}),
		);
		expect(
			within(screen.getByRole("row", { name: /Mia Tan/ })).getByText("1mo"),
		).toBeVisible();
	});

	it("narrows to the branch a code matches and opens it on the way", async () => {
		const user = userEvent.setup();
		mount();

		await user.type(
			screen.getByRole("textbox", { name: "Search the team" }),
			"70106921",
		);
		expect(screen.getByText("1 match")).toBeVisible();
		expect(namesOnScreen()).toEqual([
			"TFTeresita Fajardo",
			"KVKarina Villamor",
			"MTMia Tan",
		]);
	});

	it("counts every match and says so when there are none", async () => {
		const user = userEvent.setup();
		mount();
		const search = screen.getByRole("textbox", { name: "Search the team" });

		await user.type(search, "a");
		expect(screen.getByText("5 matches")).toBeVisible();

		await user.clear(search);
		await user.type(search, "zzz");
		expect(screen.getByText("0 matches")).toBeVisible();
		expect(screen.getByText("No one matches that search.")).toBeVisible();
	});

	it("heads the rows it reveals with an accent and indents none of them", async () => {
		const user = userEvent.setup();
		mount();

		const nameCellOf = (name: RegExp) =>
			within(screen.getByRole("row", { name })).getAllByRole("cell")[0];
		const paddingOf = (cell: HTMLElement | undefined) =>
			[...(cell?.classList ?? [])].filter((c) => /^p[a-z]?-/.test(c)).sort();

		const open = screen.getByRole("button", {
			name: "Show the 2 in Teresita Fajardo's downline",
		});
		await user.click(open);

		const head = nameCellOf(/Teresita Fajardo/);
		expect(head).toHaveClass("bg-accent", "font-semibold");
		// every level starts at the same left offset; the head is what says who they belong to
		expect(paddingOf(nameCellOf(/Karina Villamor/))).toEqual(paddingOf(head));
		expect(paddingOf(nameCellOf(/Divina Grace Espino/))).toEqual(
			paddingOf(head),
		);

		await user.click(open);
		expect(nameCellOf(/Teresita Fajardo/)).not.toHaveClass("bg-accent");
	});

	it("keeps the search in force on the way to the tree", async () => {
		const user = userEvent.setup();
		mount();

		await user.type(
			screen.getByRole("textbox", { name: "Search the team" }),
			"Mia",
		);
		await user.click(screen.getByRole("radio", { name: "Tree" }));

		const tree = screen.getByRole("list", { name: "Team tree" });
		// the branch the match sits under, drawn whole, and no other
		expect(within(tree).getByText("Alex Sandoval")).toBeVisible();
		for (const name of ["Teresita Fajardo", "Karina Villamor", "Mia Tan"])
			expect(within(tree).getByText(name)).toBeVisible();
		expect(
			within(tree).queryByText("Divina Grace Espino"),
		).not.toBeInTheDocument();
		expect(within(tree).queryByText("Chona Ramirez")).not.toBeInTheDocument();
		expect(screen.getByText("1 match")).toBeVisible();
		expect(
			screen.queryByRole("table", { name: "Direct agents" }),
		).not.toBeInTheDocument();
	});

	it("opens an agent by code from the name, without toggling the row under it", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount();

		await user.click(screen.getByRole("button", { name: "Teresita Fajardo" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70106114");
		expect(screen.queryByText("Karina Villamor")).not.toBeInTheDocument();
	});
});

describe("TeamTable, with a delisted agent", () => {
	const gone = {
		...teresita,
		delistedOn: "2026-09-01",
		status: "closed" as const,
	};
	const mountDelisted = () => mount({ directs: [divina, gone, chona] });
	const showDelisted = async () => {
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Filter status" }));
		await user.click(screen.getByRole("checkbox", { name: "Show delisted" }));
		await user.keyboard("{Escape}");
	};

	it("leaves them out by default and hands their directs to the um", async () => {
		mountDelisted();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Filter status" }));
		expect(
			screen.getByRole("checkbox", { name: "Show delisted" }),
		).not.toBeChecked();
		expect(namesOnScreen()).toEqual([
			"CRChona Ramirez",
			"DEDivina Grace Espino",
			"KVKarina Villamor",
		]);
		expect(screen.queryByText(/^Delisted/)).not.toBeInTheDocument();
	});

	it("shows the full tree with the mark once asked", async () => {
		mountDelisted();
		await showDelisted();
		expect(namesOnScreen()).toEqual([
			"DEDivina Grace Espino",
			"TFTeresita Fajardo",
			"CRChona Ramirez",
		]);
		expect(cellsOf(/Teresita Fajardo/)).toEqual([
			"TFTeresita Fajardo",
			"70106114",
			"Delisted 1 Sep",
			expect.any(String),
			"(+2)",
		]);
	});

	it("does not open a delisted row", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mountDelisted();
		await showDelisted();
		expect(
			screen.queryByRole("button", { name: "Teresita Fajardo" }),
		).not.toBeInTheDocument();
		await user.click(screen.getByText("Teresita Fajardo"));
		expect(onOpenAgent).not.toHaveBeenCalled();
	});

	it("does not open a delisted node in the tree", async () => {
		const user = userEvent.setup();
		mountDelisted();
		await user.click(screen.getByRole("radio", { name: "Tree" }));
		await user.click(screen.getByRole("checkbox", { name: "Show delisted" }));
		expect(screen.getByText("Delisted 1 Sep")).toBeVisible();
		expect(
			screen.queryByRole("button", { name: /Teresita Fajardo/ }),
		).not.toBeInTheDocument();
	});

	it("searches only what the filter shows", async () => {
		const user = userEvent.setup();
		mountDelisted();
		const search = screen.getByRole("textbox", { name: "Search the team" });

		await user.type(search, "Teresita");
		expect(screen.getByText("0 matches")).toBeVisible();

		await showDelisted();
		expect(screen.getByText("1 match")).toBeVisible();
		expect(namesOnScreen()).toEqual(["TFTeresita Fajardo"]);
	});

	it("filters from the status column in the table, not from the toolbar", async () => {
		mountDelisted();
		expect(
			screen.queryByRole("checkbox", { name: "Show delisted" }),
		).not.toBeInTheDocument();
		expect(
			within(screen.getByRole("columnheader", { name: /^Status/ })).getByRole(
				"button",
				{ name: "Filter status" },
			),
		).toBeVisible();

		await showDelisted();
		expect(
			screen.getByRole("button", { name: "Filter status, delisted shown" }),
		).toBeVisible();
		expect(screen.getByText("Delisted 1 Sep")).toBeVisible();
	});

	it("keeps the toolbar checkbox in the tree, and the one choice across both layouts", async () => {
		const user = userEvent.setup();
		mountDelisted();
		await user.click(screen.getByRole("radio", { name: "Tree" }));
		const box = screen.getByRole("checkbox", { name: "Show delisted" });
		expect(box).not.toBeChecked();
		expect(screen.queryByText("Delisted 1 Sep")).not.toBeInTheDocument();

		await user.click(box);
		expect(screen.getByText("Delisted 1 Sep")).toBeVisible();

		await user.click(screen.getByRole("radio", { name: "Table" }));
		expect(
			screen.queryByRole("checkbox", { name: "Show delisted" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Filter status, delisted shown" }),
		).toBeVisible();
	});

	it("puts a deeper delisted agent's recruits under the um, not one level up", () => {
		const goneKarina = {
			...karina,
			delistedOn: "2026-09-01",
			status: "closed" as const,
		};
		mount({ directs: [{ ...teresita, directs: [goneKarina] }] });
		expect(namesOnScreen()).toEqual(["MTMia Tan", "TFTeresita Fajardo"]);
		expect(cellsOf(/Teresita Fajardo/)[4]).toBe("0");
	});

	it("draws no filter on a team with nobody delisted", async () => {
		const user = userEvent.setup();
		mount();
		expect(
			screen.queryByRole("button", { name: /^Filter status/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("checkbox", { name: "Show delisted" }),
		).not.toBeInTheDocument();
		await user.click(screen.getByRole("radio", { name: "Tree" }));
		expect(
			screen.queryByRole("checkbox", { name: "Show delisted" }),
		).not.toBeInTheDocument();
	});
});
