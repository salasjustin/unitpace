// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TeamMember } from "@/team/members";
import { TeamTree, type TeamTreeProps } from "./team-tree";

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
const divina = member({
	id: "s1",
	name: "Divina Grace Espino",
	agentCode: "70105843",
});

function mount(over: Partial<TeamTreeProps> = {}) {
	const props: TeamTreeProps = {
		root: { name: "Alex Sandoval", note: "Unit Manager" },
		rows: [divina, teresita],
		onOpenAgent: vi.fn(),
		empty: "Nobody here yet.",
		...over,
	};
	render(<TeamTree {...props} />);
	return props;
}

const tree = () => screen.getByRole("list", { name: "Team tree" });

describe("TeamTree", () => {
	it("hangs the whole unit under the manager, counting each downline once", () => {
		mount();

		const [top] = within(tree()).getAllByRole("listitem");
		expect(top).toHaveTextContent("Alex Sandoval");
		expect(top).toHaveTextContent("Unit Manager");

		for (const name of [
			"Divina Grace Espino",
			"Teresita Fajardo",
			"Karina Villamor",
			"Mia Tan",
		])
			expect(screen.getByText(name)).toBeVisible();

		// only the two with somebody under them say so
		expect(
			screen.getByRole("button", { name: /Teresita Fajardo.*2 in downline/ }),
		).toBeVisible();
		expect(
			screen.getByRole("button", { name: /Karina Villamor.*1 in downline/ }),
		).toBeVisible();
		expect(screen.getAllByText(/in downline/)).toHaveLength(2);
		expect(
			screen.getByRole("button", { name: "Divina Grace Espino" }),
		).toBeVisible();
	});

	it("opens the agent a node carries", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount();

		await user.click(screen.getByRole("button", { name: "Mia Tan" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70106921");
	});

	it("draws nothing above the top level without a root", () => {
		mount({ root: null });

		expect(screen.queryByText("Unit Manager")).not.toBeInTheDocument();
		expect(within(tree()).getAllByRole("listitem")).toHaveLength(4);
		expect(screen.getByText("Divina Grace Espino")).toBeVisible();
	});

	it("says so in place of the whole tree, root included, when nobody is under it", () => {
		mount({ rows: [], empty: "No one matches that search." });

		expect(screen.getByText("No one matches that search.")).toBeVisible();
		expect(
			screen.queryByRole("list", { name: "Team tree" }),
		).not.toBeInTheDocument();
		expect(screen.queryByText("Alex Sandoval")).not.toBeInTheDocument();
	});
});
