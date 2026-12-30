// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TeamMember } from "@/team/members";
import { MyTeamPage } from "./-my-team-page";

const bea: TeamMember = {
	id: "s2",
	name: "Mia Tan",
	agentCode: "70106921",
	status: "active",
	joined: "2026-03-02",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: null,
	directs: [],
};
const teresita: TeamMember = {
	...bea,
	id: "s1",
	name: "Teresita Fajardo",
	agentCode: "70106114",
};

describe("MyTeamPage", () => {
	it("renders the leader's own subtree, view only", () => {
		render(
			<MyTeamPage
				team={{ me: { ...teresita, directs: [bea] }, downline: 1 }}
				today="2026-09-18"
			/>,
		);

		// once in the phone's flat list, once in the table the desktop half opens on
		expect(screen.getAllByText("Mia Tan")).toHaveLength(2);
		expect(screen.getByText("View only")).toBeInTheDocument();
	});

	it("says nobody reports to them when they head no line of the unit", () => {
		render(<MyTeamPage team={null} today="2026-09-18" />);

		expect(
			screen.getByRole("heading", { level: 1, name: "My team" }),
		).toBeInTheDocument();
		expect(screen.getByText("Nobody reports to you yet.")).toBeInTheDocument();
		expect(screen.queryByText("View only")).not.toBeInTheDocument();
	});
});
