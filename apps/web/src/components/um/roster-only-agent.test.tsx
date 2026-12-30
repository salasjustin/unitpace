// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RosterLine } from "@/team/agent-detail.server";
import type { TeamMember } from "@/team/members";
import { RosterOnlyAgent } from "./roster-only-agent";

const member = (
	over: Partial<TeamMember> & { id: string; name: string },
): TeamMember => ({
	agentCode: "70106921",
	status: "no_seat",
	joined: "2026-03-09",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: null,
	directs: [],
	...over,
});

const mia = member({ id: "agent:70106921", name: "Mia Tan" });
const rosalie = member({
	id: "s7",
	name: "Rosalie Perez",
	agentCode: "70107204",
	status: "active",
	joined: "2026-05-04",
});

const line: RosterLine = {
	member: mia,
	reportsTo: { agentCode: "70106114", name: "Teresita Fajardo" },
	downline: 0,
};

function mount(over: Partial<RosterLine> = {}) {
	const props = {
		line: { ...line, ...over },
		backLink: <a href="/team">Team</a>,
		today: "2026-09-18",
		onOpenAgent: vi.fn(),
	};
	render(<RosterOnlyAgent {...props} />);
	return props;
}

/** the value beside one of the fact strip's labels */
const fact = (label: string) =>
	screen.getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;

describe("RosterOnlyAgent", () => {
	it("names the agent and says Pru lists them with no invite sent yet", () => {
		mount();
		// the trail's last crumb is the page heading, and the only one with her name
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByRole(
				"heading",
				{ level: 1, name: "Mia Tan" },
			),
		).toBeVisible();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		expect(screen.getAllByRole("heading", { name: "Mia Tan" })).toHaveLength(1);
		const said = screen.getByText(/Pru lists Mia Tan as an agent/);
		expect(said).toHaveTextContent("nobody has invited them to the app yet");
		// the invite is the Team screen's, and this page says so rather than offering one
		expect(said).toHaveTextContent("from the Team screen");
		expect(screen.getByText("No invite yet")).toBeInTheDocument();
	});

	it("reads Inactive for a tagged agent, and since when", () => {
		mount({ member: { ...mia, inactiveSince: "2026-12-03" } });
		expect(screen.getByText("Inactive")).toBeInTheDocument();
		expect(screen.getByText("Inactive since 3 Dec")).toBeInTheDocument();
		expect(screen.queryByText("No invite yet")).not.toBeInTheDocument();
	});

	it("names the person the roster puts above them", () => {
		mount();
		expect(fact("Reports to")).toHaveTextContent("Teresita Fajardo");
	});

	it("says nobody is above an agent the roster hangs at the top", () => {
		mount({ reportsTo: null });
		expect(fact("Reports to")).toHaveTextContent("Nobody above them");
	});

	it("counts the whole downline as manpower, and opens the rows under it", async () => {
		const user = userEvent.setup();
		const { onOpenAgent } = mount({
			member: { ...mia, directs: [rosalie] },
			downline: 1,
		});
		expect(fact("Manpower")).toHaveTextContent("1");

		await user.click(screen.getByRole("button", { name: "Rosalie Perez" }));
		expect(onOpenAgent).toHaveBeenCalledWith("70107204");
	});

	it("dates the appointment and how long ago it was", () => {
		mount();
		expect(fact("Joined")).toHaveTextContent("9 Mar 2026");
		expect(fact("Joined")).toHaveTextContent("6mo");
	});

	it("says no appointment date is recorded rather than leaving the line blank", () => {
		mount({ member: { ...mia, joined: null } });
		expect(fact("Joined")).toHaveTextContent("No date recorded");
	});

	it("reaches for no fact a seat would carry", () => {
		mount();
		// the defect this screen replaced: a page reading a month, points and a sign-in off an
		// agent that has none of them
		expect(document.body.textContent).not.toMatch(
			/sign in|signed in|points|self-reported|%|september|target/i,
		);
		// no invite of its own, no close-seat, no upline picker
		expect(screen.queryAllByRole("button")).toHaveLength(0);
	});
});
