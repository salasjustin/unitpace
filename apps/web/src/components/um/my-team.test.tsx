// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TeamMember } from "@/team/members";
import type { MyTeam } from "@/team/my-team.server";
import { MyTeamView, type MyTeamViewProps } from "./my-team";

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

const mia = member({ id: "s4", name: "Mia Tan", agentCode: "70106921" });
const karina = member({
	id: "s3",
	name: "Karina Villamor",
	agentCode: "70106412",
	directs: [mia],
});
const teresita = member({
	id: "s2",
	name: "Teresita Fajardo",
	agentCode: "70106114",
	directs: [karina],
});

function mount(over: Partial<MyTeam> = {}) {
	const props: MyTeamViewProps = {
		team: { me: teresita, downline: 2, ...over },
		today: "2026-09-18",
		onOpenAgent: vi.fn(),
	};
	render(<MyTeamView {...props} />);
	return props;
}

describe("MyTeamView", () => {
	it("counts the people under the leader and says the screen is read only", () => {
		mount();
		expect(screen.getByText("2 people under you ·")).toBeVisible();
		expect(screen.getByText("View only")).toBeVisible();
	});

	it("draws the leader's directs with no row for the leader", () => {
		mount();
		const table = screen.getByRole("table", { name: "Your team" });
		expect(within(table).getByText("Karina Villamor")).toBeVisible();
		expect(
			within(table).queryByText("Teresita Fajardo"),
		).not.toBeInTheDocument();
	});

	it("hands a phone the whole downline flat, with no tree and no switch", () => {
		mount();
		const list = screen.getByRole("list", { name: "Your team" });
		// the flat half is the phone's alone; from lg up the switch and its two layouts replace it
		expect(list.closest("div")).toHaveClass("lg:hidden");

		const rows = within(list).getAllByRole("listitem");
		expect(rows).toHaveLength(2);
		// the indirect report the table keeps behind a manpower count reads as its own row here
		expect(rows[0]).toHaveTextContent("Karina Villamor70106412Active");
		expect(rows[1]).toHaveTextContent("Mia Tan70106921Active");
		expect(within(list).queryAllByRole("list")).toHaveLength(0);
		expect(
			within(list).queryByText("Teresita Fajardo"),
		).not.toBeInTheDocument();
	});

	it("keeps the switch and both layouts from lg up", () => {
		mount();
		const desktop = screen
			.getByRole("radio", { name: "Tree" })
			.closest<HTMLElement>("div.hidden");
		if (!desktop) throw new Error("the switch sits outside the desktop half");
		expect(
			within(desktop).getByRole("table", { name: "Your team" }),
		).toBeInTheDocument();
	});

	it("roots the tree at the leader, marked as them", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount();

		await user.click(screen.getByRole("radio", { name: "Tree" }));
		const tree = screen.getByRole("list", { name: "Team tree" });
		expect(within(tree).getByText("Teresita Fajardo")).toBeVisible();
		expect(within(tree).getByText("You")).toBeVisible();
		expect(
			within(tree).getByRole("button", {
				name: /Karina Villamor.*1 in downline/,
			}),
		).toBeVisible();

		await user.click(within(tree).getByRole("button", { name: "Mia Tan" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70106921");
	});

	it("renders a leader with nobody under them", async () => {
		const user = userEvent.setup();
		mount({ me: { ...teresita, directs: [] }, downline: 0 });
		expect(screen.getByText("0 people under you ·")).toBeVisible();
		// both halves say it: the phone's flat list and the table the desktop opens on
		expect(screen.getAllByText("Nobody reports to you yet.")).toHaveLength(2);

		// and so does the tree, in place of the leader's node alone
		await user.click(screen.getByRole("radio", { name: "Tree" }));
		expect(screen.getAllByText("Nobody reports to you yet.")).toHaveLength(2);
		expect(
			screen.queryByRole("list", { name: "Team tree" }),
		).not.toBeInTheDocument();
	});
});
