// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Promotion } from "@/carrier/promotion.server";
import type { CloseOutcome } from "@/components/team/close-seat-dialog";
import type { ResendOutcome } from "@/components/team/resend-invite-button";
import type { MoveAgentResult } from "@/team/agent-detail.server";
import type { TeamMember } from "@/team/members";
import {
	type AddOutcome,
	type AgentChallenge,
	AgentDetailView,
	type AgentDetailViewProps,
	type JoinableChallenge,
} from "./agent-detail";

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

const detail: AgentDetailViewProps["detail"] = {
	member: teresita,
	reportsTo: { agentCode: "70100001", name: "Alex Sandoval" },
	downline: 2,
	signIn: {
		status: "active",
		email: "teresita.bautista@example.com",
		signsInWith: "google",
	},
};

const sprint: AgentChallenge = {
	id: "c1",
	title: "September Sprint",
	endsOn: "2026-09-30",
	points: 150,
	place: 2,
	of: 8,
	goal: 120,
	met: true,
};
const booth: AgentChallenge = {
	id: "c2",
	title: "Booth Weekend",
	endsOn: "2026-10-05",
	points: 40,
	place: 5,
	of: 12,
	goal: 100,
	met: false,
};
const openField: AgentChallenge = {
	id: "c3",
	title: "Open Field",
	endsOn: "2026-10-15",
	points: 12,
	place: 3,
	of: 6,
	goal: null,
	met: null,
};

const joinable: JoinableChallenge[] = [
	{
		id: "c4",
		title: "Q4 Kickoff",
		startsOn: "2026-09-01",
		endsOn: "2026-10-20",
		upcoming: false,
	},
	{
		id: "c5",
		title: "October Push",
		startsOn: "2026-10-01",
		endsOn: "2026-10-31",
		upcoming: true,
	},
];

const uplineChoices = [
	{ agentCode: "70100001", name: "Alex Sandoval" },
	{ agentCode: "70105843", name: "Divina Grace Espino" },
	{ agentCode: "70106114", name: "Teresita Fajardo" },
	{ agentCode: "70106412", name: "Karina Villamor" },
	{ agentCode: "70106921", name: "Mia Tan" },
];

const moved: MoveAgentResult = {
	ok: true,
	agentCode: "70106114",
	reportsTo: "70105843",
};

const promotion: Promotion = {
	agentCode: "70106114",
	window: { start: "2025-10-01", end: "2026-09-18" },
	subteamProduction: { value: 2_140_000, gate: 2_000_000, met: true },
	personalProduction: { value: 612_000, gate: 750_000, met: false },
	activeAgents: { value: 2.75, gate: 3, met: false },
	persistency: { rate: 84, month: "2026-08", gate: 80, met: true },
	met: 2,
	coveredFrom: "2025-09",
};

function mount(
	over: Partial<AgentDetailViewProps["detail"]> = {},
	onMove = vi.fn(async (): Promise<MoveAgentResult> => moved),
	// the gates are the seated agent's reading, and most of this screen is read without them
	gates: Promotion | null = null,
	rest: Partial<AgentDetailViewProps> = {},
) {
	const props: AgentDetailViewProps = {
		detail: { ...detail, ...over },
		backLink: <a href="/team">Team</a>,
		today: "2026-09-18",
		uplineChoices,
		onCloseSeat: vi.fn(async (): Promise<CloseOutcome> => ({ ok: true })),
		onMove,
		onOpenAgent: vi.fn(),
		onResendInvite: vi.fn(async (): Promise<ResendOutcome> => ({ ok: true })),
		promotion: gates,
		challenges: [sprint, booth, openField],
		joinable,
		onAddToChallenge: vi.fn(async (): Promise<AddOutcome> => ({ ok: true })),
		screenLink: (screen, { className, children }) => (
			<a className={className} href={`/${screen}?agent=70106114`}>
				{children}
			</a>
		),
		challengeLink: (id, { className, children }) => (
			<a className={className} href={`/challenges/${id}`}>
				{children}
			</a>
		),
		startChallengeLink: ({ className, children }) => (
			<a className={className} href="/challenges">
				{children}
			</a>
		),
		...rest,
	};
	render(<AgentDetailView {...props} />);
	return props;
}

/** the value beside one of the identity strip's labels; the table repeats those words as headers */
const fact = (label: string) =>
	screen.getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;

const challengeRow = (title: string) =>
	screen.getByRole("link", { name: new RegExp(title) });

const addPress = () =>
	screen.getByRole("button", { name: /Add to (a challenge|another)/ });

const openPicker = async (user: ReturnType<typeof userEvent.setup>) =>
	user.click(
		screen.getByRole("button", {
			name: "Change who Teresita Fajardo reports to",
		}),
	);

describe("AgentDetailView", () => {
	it("heads the screen with the agent and their standing in the unit", () => {
		mount();
		// the trail's last crumb is the page heading
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByRole(
				"heading",
				{ level: 1, name: "Teresita Fajardo" },
			),
		).toBeVisible();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		expect(fact("Agent code")).toHaveTextContent("70106114");
		expect(fact("Status")).toHaveTextContent("Active");
		expect(fact("Joined")).toHaveTextContent("12 Feb 2024");
		expect(fact("Joined")).toHaveTextContent("2yr");
		// the whole downline, not the one agent reporting straight to her
		expect(fact("Manpower")).toHaveTextContent("2");
	});

	it("reads Inactive, never Active, for a tagged agent who still signs in", () => {
		mount({ member: { ...teresita, inactiveSince: "2026-12-03" } });
		expect(fact("Status")).toHaveTextContent("InactiveInactive since 3 Dec");
		expect(within(fact("Status")).queryByText("Active")).toBeNull();
	});

	it("keeps a closed seat's word beside the tag, which it does not contradict", () => {
		mount({
			member: { ...teresita, status: "closed", inactiveSince: "2026-12-03" },
			signIn: { status: "closed", email: "teresita.bautista@example.com" },
		});
		expect(fact("Status")).toHaveTextContent("Seat closedInactive since 3 Dec");
	});

	it("marks an active agent inactive behind a confirmation that names who their directs fall under", async () => {
		const user = userEvent.setup();
		const onSetInactive = vi.fn(async () => null);
		mount({}, undefined, null, {
			onSetInactive,
			inactiveUpline: { name: "Alex Sandoval" },
		});

		await user.click(screen.getByRole("button", { name: "Mark inactive" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("Mark Teresita Fajardo inactive?");
		expect(dialog).toHaveTextContent(
			"Their 1 direct is listed under Alex Sandoval.",
		);
		expect(onSetInactive).not.toHaveBeenCalled();

		await user.click(
			within(dialog).getByRole("button", { name: "Mark inactive" }),
		);

		await waitFor(() =>
			expect(onSetInactive).toHaveBeenCalledWith(teresita, true),
		);
	});

	it("offers no Mark inactive press without a writer to call", () => {
		mount();
		expect(screen.queryByRole("button", { name: "Mark inactive" })).toBeNull();
	});

	it("trails back the way the caller came, with the agent as the last crumb", () => {
		mount();
		const trail = screen.getByRole("navigation", { name: "breadcrumb" });
		expect(within(trail).getByRole("link", { name: "Team" })).toHaveAttribute(
			"href",
			"/team",
		);
		expect(trail).toHaveTextContent("Team/Teresita Fajardo");
		// the crumb is the one heading with her name: nothing restates it below the trail
		expect(
			screen.getAllByRole("heading", { name: "Teresita Fajardo" }),
		).toHaveLength(1);
	});

	it("names the person the agent reports to", () => {
		mount();
		expect(fact("Reports to")).toHaveTextContent("Alex Sandoval");
	});

	it("says nobody is above a seat at the top of the unit", () => {
		mount({ reportsTo: null });
		expect(fact("Reports to")).toHaveTextContent("Nobody above them");
	});

	it("keeps the Change trigger's type role off the button that sets text-sm", () => {
		mount();
		const trigger = screen.getByRole("button", {
			name: "Change who Teresita Fajardo reports to",
		});
		// tailwind emits the roles ahead of the stock sizes, so text-sm wins wherever they share
		// an element — the role only lands if it sits on a child of the vendored button
		expect(trigger).not.toHaveClass("text-caption");
		expect(within(trigger).getByText("Change")).toHaveClass("text-caption");
	});

	it("offers no upline the move could only refuse", async () => {
		const user = userEvent.setup();
		mount();

		await openPicker(user);
		expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
			"ASAlex Sandoval70100001",
			"DEDivina Grace Espino70105843",
		]);
	});

	it("finds an upline by agent code as well as by name", async () => {
		const user = userEvent.setup();
		mount();

		await openPicker(user);
		await user.type(
			screen.getByRole("combobox", { name: "Who they report to" }),
			"70105843",
		);
		await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
		expect(screen.getByRole("option")).toHaveTextContent("Divina Grace Espino");
	});

	it("moves the agent under the upline that was chosen", async () => {
		const user = userEvent.setup();
		const onMove = vi.fn(async (): Promise<MoveAgentResult> => moved);
		mount({}, onMove);

		await openPicker(user);
		await user.click(
			screen.getByRole("option", { name: /Divina Grace Espino/ }),
		);

		expect(onMove).toHaveBeenCalledWith("70105843");
		// the answer landed, so the picker has nothing left to ask
		await waitFor(() =>
			expect(screen.queryByRole("option")).not.toBeInTheDocument(),
		);
	});

	it("says why a refused move was refused, with the picker still open", async () => {
		const user = userEvent.setup();
		const onMove = vi.fn(
			async (): Promise<MoveAgentResult> => ({ ok: false, reason: "cycle" }),
		);
		mount({}, onMove);

		await openPicker(user);
		await user.click(
			screen.getByRole("option", { name: /Divina Grace Espino/ }),
		);

		expect(
			await screen.findByText("That would put them under their own downline."),
		).toBeVisible();
		expect(
			screen.getByRole("option", { name: /Divina Grace Espino/ }),
		).toBeVisible();
	});

	it("reports an upline that has left the team in the words of the refusal", async () => {
		const user = userEvent.setup();
		const onMove = vi.fn(
			async (): Promise<MoveAgentResult> => ({
				ok: false,
				reason: "unknown_upline",
			}),
		);
		mount({}, onMove);

		await openPicker(user);
		await user.click(
			screen.getByRole("option", { name: /Divina Grace Espino/ }),
		);

		expect(
			await screen.findByText("That agent is no longer on the team."),
		).toBeVisible();
	});

	it("draws the directs without the team screen's search or segments", () => {
		mount();
		const table = screen.getByRole("table", { name: "Direct agents" });
		expect(within(table).getByText("Karina Villamor")).toBeVisible();
		expect(
			screen.queryByRole("textbox", { name: "Search the team" }),
		).not.toBeInTheDocument();
		expect(screen.queryByRole("radio")).not.toBeInTheDocument();
	});

	it("draws no appointment and no referral anywhere on the page", () => {
		mount({}, undefined, promotion);
		// the counters named the presentation step for the appointment behind it
		expect(document.body).not.toHaveTextContent(
			/appointment|presentation|referral/i,
		);
	});
});

describe("AgentDetailView, promotion", () => {
	it("reads a seated agent's four gates as cards, the subteam figure on the first", () => {
		mount({}, undefined, promotion);

		// the card, reached from the heading it puts its own name in
		const card = screen
			.getByRole("heading", { level: 2, name: "Promotion" })
			.closest("section") as HTMLElement;
		expect(card.querySelectorAll("[data-slot=progress]").length).toBe(4);
		expect(within(card).getByText("Subteam production")).toBeVisible();
		expect(within(card).getByText("Personal production")).toBeVisible();
		expect(within(card).getByText("Avg monthly active agents")).toBeVisible();
		expect(within(card).getByText("Personal persistency")).toBeVisible();
		// the subteam figure is the first card's own measure, not a block of its own
		expect(within(card).getByText("₱2,140,000")).toBeVisible();
		expect(screen.queryByText("Subteam API (12 mo)")).not.toBeInTheDocument();
	});

	it("leaves off the line about whose decision promotion is", () => {
		mount({}, undefined, promotion);
		expect(document.body).not.toHaveTextContent("Pru's decision");
	});

	it("shows no promotion for a code the unit's table seats nobody on", () => {
		mount();

		expect(
			screen.queryByRole("heading", { name: "Promotion" }),
		).not.toBeInTheDocument();
		// the gates are one section of the screen, not its condition for drawing
		expect(screen.getByRole("table", { name: "Direct agents" })).toBeVisible();
		expect(fact("Manpower")).toHaveTextContent("2");
	});
});

describe("AgentDetailView, header", () => {
	it("puts the sign-in email beside the agent's name", () => {
		mount();
		expect(
			screen.getByRole("heading", { level: 1, name: "Teresita Fajardo" }),
		).toBeVisible();
		expect(screen.getByText("teresita.bautista@example.com")).toBeVisible();
	});

	it("offers no resend to an agent who has signed in", () => {
		mount();
		expect(
			screen.queryByRole("button", { name: "Resend invite" }),
		).not.toBeInTheDocument();
	});

	it("resends the invite of an agent who has not signed in yet", async () => {
		const user = userEvent.setup();
		const props = mount({
			signIn: {
				status: "invited",
				email: "teresita.bautista@example.com",
				invitedOn: "2026-09-10",
				unsent: false,
			},
		});
		await user.click(screen.getByRole("button", { name: "Resend invite" }));
		expect(props.onResendInvite).toHaveBeenCalledTimes(1);
		expect(
			await screen.findByRole("button", { name: "Invite sent" }),
		).toBeVisible();
	});

	it("asks before closing the seat, in the shipped confirmation", async () => {
		const user = userEvent.setup();
		const props = mount();
		await user.click(screen.getByRole("button", { name: "Close seat" }));
		const confirm = screen.getByRole("dialog", { name: "Close the seat" });
		expect(confirm).toHaveTextContent(
			"Teresita Fajardo loses their sign-in the moment you close it.",
		);
		expect(props.onCloseSeat).not.toHaveBeenCalled();
		await user.click(
			within(confirm).getByRole("button", { name: "Close the seat" }),
		);
		expect(props.onCloseSeat).toHaveBeenCalledTimes(1);
	});

	it("offers no close on a seat already closed", () => {
		mount({
			signIn: { status: "closed", email: "teresita.bautista@example.com" },
		});
		expect(
			screen.queryByRole("button", { name: "Close seat" }),
		).not.toBeInTheDocument();
	});

	it("carries no side card and no month of self-reported activity", () => {
		mount();
		expect(
			screen.queryByRole("heading", { name: "Sign-in" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: "September" }),
		).not.toBeInTheDocument();
		expect(document.body).not.toHaveTextContent(/Self-reported|Approached/);
	});
});

describe("AgentDetailView, see this agent in", () => {
	it("links on to the four screens, each through the caller's link", () => {
		mount();
		const links = within(
			screen.getByRole("navigation", { name: "See this agent in" }),
		).getAllByRole("link");
		expect(
			links.map((link) => [link.textContent, link.getAttribute("href")]),
		).toEqual([
			["Production", "/production?agent=70106114"],
			["Sales", "/sales?agent=70106114"],
			["Recruitment", "/recruitment?agent=70106114"],
			["Activities", "/activities?agent=70106114"],
		]);
	});
});

describe("AgentDetailView, challenges", () => {
	it("reads each challenge as points, place in the field and the goal", () => {
		mount();
		expect(challengeRow("September Sprint")).toHaveAttribute(
			"href",
			"/challenges/c1",
		);
		expect(challengeRow("September Sprint")).toHaveTextContent(
			/Ends 30 Sep.*150 pts.*2nd of 8.*Goal 120.*Met/,
		);
		expect(challengeRow("Booth Weekend")).toHaveTextContent(
			/40 pts.*5th of 12.*Goal 100.*60 short/,
		);
	});

	it("names no place for a challenge they have no points in yet", () => {
		mount({}, undefined, null, {
			challenges: [
				{ ...openField, points: 0, place: 1 },
				{ ...booth, points: 0, place: 1 },
			],
		});
		expect(challengeRow("Open Field")).toHaveTextContent(/No points yet/);
		expect(challengeRow("Open Field")).not.toHaveTextContent(/1st/);
		expect(challengeRow("Booth Weekend")).toHaveTextContent(
			/No points yet.*Goal 100.*100 short/,
		);
		expect(challengeRow("Booth Weekend")).not.toHaveTextContent(/1st/);
	});

	it("draws a bar only against a goal", () => {
		mount();
		expect(
			challengeRow("September Sprint").querySelectorAll("[data-slot=progress]"),
		).toHaveLength(1);
		const open = challengeRow("Open Field");
		expect(open).toHaveTextContent(/12 pts.*3rd of 6/);
		expect(open).not.toHaveTextContent(/Goal|Met|short/);
		expect(open.querySelectorAll("[data-slot=progress]")).toHaveLength(0);
	});

	it("offers another challenge once they are in one", () => {
		mount();
		expect(addPress()).toHaveTextContent("Add to another");
	});

	it("offers a first challenge while they are in none", () => {
		mount({}, undefined, null, { challenges: [] });
		expect(addPress()).toHaveTextContent("Add to a challenge");
		expect(screen.queryByRole("link", { name: /pts/ })).not.toBeInTheDocument();
	});

	it("lists what they can join, marking the one yet to start", async () => {
		const user = userEvent.setup();
		mount();
		await user.click(addPress());
		const list = screen.getByRole("listbox", {
			name: "Add Teresita Fajardo to a challenge",
		});
		expect(
			within(list)
				.getAllByRole("option")
				.map((option) => option.textContent),
		).toEqual(["Q4 KickoffEnds 20 Oct", "October PushStarts 1 Oct"]);
	});

	it("adds them to the challenge picked, saying so while it saves", async () => {
		const user = userEvent.setup();
		let finish = (_: AddOutcome) => {};
		const onAddToChallenge = vi.fn(
			(_: string) => new Promise<AddOutcome>((resolve) => (finish = resolve)),
		);
		mount({}, undefined, null, { onAddToChallenge });
		await user.click(addPress());
		await user.click(screen.getByRole("option", { name: /October Push/ }));

		expect(onAddToChallenge).toHaveBeenCalledWith("c5");
		expect(
			screen.getByRole("option", { name: /October Push/ }),
		).toHaveTextContent("Adding…");
		// a second pick while the first is saving writes nothing
		await user.click(screen.getByRole("option", { name: /Q4 Kickoff/ }));
		expect(onAddToChallenge).toHaveBeenCalledTimes(1);

		finish({ ok: true });
		await waitFor(() =>
			expect(screen.queryByRole("listbox")).not.toBeInTheDocument(),
		);
	});

	it("says a picked challenge is gone, with the list still open", async () => {
		const user = userEvent.setup();
		mount({}, undefined, null, {
			onAddToChallenge: vi.fn(
				async (): Promise<AddOutcome> => ({ ok: false, reason: "gone" }),
			),
		});
		await user.click(addPress());
		await user.click(screen.getByRole("option", { name: /Q4 Kickoff/ }));

		expect(
			await screen.findByText("That challenge no longer exists."),
		).toBeVisible();
		expect(
			screen.getByRole("option", { name: /Q4 Kickoff/ }),
		).toHaveTextContent("Ends 20 Oct");
	});

	it("says there is nothing to add them to, and where one is started", async () => {
		const user = userEvent.setup();
		mount({}, undefined, null, { joinable: [] });
		await user.click(addPress());

		expect(screen.getByText("No challenge to add them to.")).toBeVisible();
		expect(
			screen.getByRole("link", { name: "Start a challenge" }),
		).toHaveAttribute("href", "/challenges");
		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
	});
});
