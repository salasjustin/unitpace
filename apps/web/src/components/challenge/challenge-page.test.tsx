// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RowClientCount } from "@/challenge/challenge-clients.server";
import type {
	ChallengeDetail,
	ChallengeWriteResult,
} from "@/challenge/compose-challenge.server";
import { ChallengePage } from "./challenge-page";

const running: ChallengeDetail = {
	id: "c1",
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-15",
	goal: null,
	prize: null,
	firstDaysFromCoded: null,
	groups: [],
	rows: [
		{
			id: "row-1",
			funnelStep: "approached",
			activityTypeId: null,
			activityName: null,
			variants: [],
			rule: { countDays: false, minApi: null },
			client: null,
			pointsEach: 10,
			forEveryN: 25,
			dailyCap: 10,
			totalCap: null,
			groupId: null,
		},
		{
			id: "row-2",
			funnelStep: null,
			activityTypeId: "post",
			activityName: "Post",
			variants: [{ id: "post-where-fb-wall", name: "FB wall" }],
			rule: { countDays: false, minApi: null },
			client: null,
			pointsEach: 3,
			forEveryN: null,
			dailyCap: 6,
			totalCap: null,
			groupId: null,
		},
	],
	members: [
		{ agentCode: "70180023", name: "Alex Reyes" },
		{ agentCode: "70180024", name: "Bea Santos" },
	],
	score: {
		challengeId: "c1",
		members: [
			{
				agentCode: "70180023",
				total: 23,
				rows: [
					{ rowId: "row-1", count: 50, points: 20 },
					{ rowId: "row-2", count: 1, points: 3 },
				],
			},
			{
				agentCode: "70180024",
				total: 40,
				rows: [
					{ rowId: "row-1", count: 100, points: 40 },
					{ rowId: "row-2", count: 0, points: 0 },
				],
			},
		],
	},
};

const draw = (
	challenge: ChallengeDetail,
	today = "2026-04-09",
	clientCounts: RowClientCount[] = [],
	onDelete: () => Promise<ChallengeWriteResult> = async () => ({ ok: true }),
) =>
	render(
		<ChallengePage
			backLink={<a href="/challenges">Challenges</a>}
			challenge={challenge}
			clientCounts={clientCounts}
			occupations={[
				{ id: "doctor", name: "Doctor" },
				{ id: "nurse", name: "Nurse" },
			]}
			editLink={({ className, children }) => (
				<a className={className} href="/challenges/c1/compose">
					{children}
				</a>
			)}
			onDelete={onDelete}
			today={today}
		/>,
	);

describe("ChallengePage", () => {
	it("heads the page with the trail's last crumb, and restates it nowhere", () => {
		draw(running);
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByRole(
				"heading",
				{ level: 1, name: "April Running Man" },
			),
		).toBeVisible();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		expect(
			screen.getAllByRole("heading", { name: "April Running Man" }),
		).toHaveLength(1);
	});

	it("offers no copy control: a new challenge copies from the list's modal alone", () => {
		draw(running);
		for (const role of ["button", "link", "menuitem"] as const)
			expect(
				screen.queryByRole(role, { name: /copy|duplicate/i }),
			).not.toBeInTheDocument();
		expect(document.body.textContent).not.toMatch(/\bcopy\b/i);
	});

	it("holds the standings heading row and its body in one card", () => {
		draw(running);
		const card = screen.getByRole("region", { name: "Standings" });
		expect(
			within(card).getByRole("heading", { name: "Standings" }),
		).toBeInTheDocument();
		const places = within(card).getAllByRole("listitem");
		// ranked on points, most first
		expect(places[0]).toHaveTextContent("Bea Santos");
		expect(places[0]).toHaveTextContent("40");
		expect(places[1]).toHaveTextContent("Alex Reyes");
	});

	it("says where the window stands today, with the days gone as a bar", () => {
		draw(running);
		expect(screen.getByText("1–15 Apr 2026")).toBeInTheDocument();
		expect(screen.getByText("day 9 of 15")).toBeInTheDocument();
		expect(
			screen.getByRole("progressbar", { name: "Days gone" }),
		).toHaveAttribute("aria-valuenow", "60");
		// the standings and the activities table carry both counts
		expect(screen.queryByText(/2 agents, 2 activities/)).toBeNull();
	});

	it("draws the bar empty before the start and full once it has ended", () => {
		const { unmount } = draw(running, "2026-03-30");
		expect(screen.getByText("starts in 2 days")).toBeInTheDocument();
		expect(
			screen.getByRole("progressbar", { name: "Days gone" }),
		).toHaveAttribute("aria-valuenow", "0");
		unmount();
		draw(running, "2026-04-20");
		expect(screen.getByText("ended")).toBeInTheDocument();
		expect(
			screen.getByRole("progressbar", { name: "Days gone" }),
		).toHaveAttribute("aria-valuenow", "100");
	});

	it("sums each row over the members", () => {
		draw(running);
		const card = screen.getByRole("region", { name: "Activities" });
		const approached = within(card).getByRole("row", { name: /Approached/ });
		expect(approached).toHaveTextContent("150");
		expect(approached).toHaveTextContent("60");
		expect(
			within(card).getByRole("row", { name: /Post, FB wall/ }),
		).toHaveTextContent("3");
	});

	it("says a challenge with no members has nobody in it yet", () => {
		draw({
			...running,
			members: [],
			score: { challengeId: "c1", members: [] },
		});
		const card = screen.getByRole("region", { name: "Standings" });
		expect(within(card).getByText(/Nobody is in it yet/)).toBeInTheDocument();
		expect(within(card).queryByRole("list")).toBeNull();
	});

	it("says a challenge with no rows pays for nothing yet", () => {
		draw({ ...running, rows: [] }, "2026-03-30");
		const card = screen.getByRole("region", { name: "Activities" });
		expect(within(card).getByText(/pays for nothing yet/)).toBeInTheDocument();
		expect(screen.getByText(/starts in 2 days/)).toBeInTheDocument();
	});
});

describe("ChallengePage, the goal and the prize", () => {
	it("draws no goal at all when the challenge sets none", () => {
		draw(running);
		expect(screen.queryByRole("region", { name: "Team goal" })).toBeNull();
		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText("Met")).toBeNull();
		expect(screen.queryByText(/Prize/)).toBeNull();
	});

	it("marks each member met or short against the goal, and draws no team bar", () => {
		draw({ ...running, goal: { points: 30 } });
		expect(screen.queryByRole("region", { name: "Team goal" })).toBeNull();
		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText(/team points/)).toBeNull();
		const card = screen.getByRole("region", { name: "Standings" });
		expect(card).toHaveTextContent("30 points each to meet the goal");
		const [bea, alex] = within(card).getAllByRole("listitem") as [
			HTMLElement,
			HTMLElement,
		];
		expect(within(bea).getByText("Met")).toHaveClass("text-met");
		expect(within(bea).getByText("40")).toHaveClass("text-met");
		expect(within(alex).queryByText("Met")).toBeNull();
		expect(within(alex).getByText("23")).toHaveClass("text-short");
		expect(alex).toHaveTextContent("7 short of the goal");
	});

	it("prints a prize with no tiers as one paragraph, as typed", () => {
		draw({ ...running, prize: "Buffet treat for 10 of 16. Bring a friend." });
		const card = screen.getByRole("region", { name: "Prize" });
		expect(
			within(card).getByText("Buffet treat for 10 of 16. Bring a friend."),
		).toBeInTheDocument();
		expect(within(card).queryByRole("list")).toBeNull();
	});

	it("lays a tiered prize out a line a sentence, condition beside reward", () => {
		draw({
			...running,
			prize:
				"10 of 16: buffet treat. 10 of 16 and an issued case of ₱36,000 API: ₱2,020 and the buffet treat.",
		});
		const card = screen.getByRole("region", { name: "Prize" });
		const [first, second] = within(card).getAllByRole("listitem") as [
			HTMLElement,
			HTMLElement,
		];
		expect(within(first).getByText("10 of 16")).toBeInTheDocument();
		expect(within(first).getByText("buffet treat")).toBeInTheDocument();
		expect(
			within(second).getByText("10 of 16 and an issued case of ₱36,000 API"),
		).toBeInTheDocument();
		expect(
			within(second).getByText("₱2,020 and the buffet treat"),
		).toBeInTheDocument();
	});

	it("sets the prize first, then activities, then standings", () => {
		draw({ ...running, prize: "Buffet treat for 10 of 16." });
		expect(
			screen
				.getAllByRole("heading", { level: 2 })
				.map((heading) => heading.textContent),
		).toEqual(["Prize", "Activities", "Standings"]);
	});

	it("draws no prize card without a prize", () => {
		draw(running);
		expect(screen.queryByRole("region", { name: "Prize" })).toBeNull();
	});
});

describe("ChallengePage, what counts", () => {
	const kash: ChallengeDetail = {
		...running,
		firstDaysFromCoded: 30,
		rows: [
			...running.rows,
			{
				id: "row-3",
				funnelStep: "issued",
				activityTypeId: null,
				activityName: null,
				variants: [],
				rule: { countDays: false, minApi: 3_600_000 },
				client: null,
				pointsEach: 1,
				forEveryN: null,
				dailyCap: null,
				totalCap: 1,
				groupId: null,
			},
			{
				id: "row-4",
				funnelStep: "career-preview",
				activityTypeId: null,
				activityName: null,
				variants: [],
				rule: { countDays: true, minApi: null },
				client: null,
				pointsEach: 1,
				forEveryN: 10,
				dailyCap: null,
				totalCap: null,
				groupId: null,
			},
		],
	};

	it("chips the challenge's first days from coded under its dates", () => {
		draw(kash);
		expect(screen.getByText("First 30 days coded")).toBeInTheDocument();
	});

	it("draws no coded chip on a challenge without the window", () => {
		draw(running);
		expect(screen.queryByText(/days coded/)).toBeNull();
	});

	it("names each row with its details and its rule", () => {
		draw(kash);
		const card = screen.getByRole("region", { name: "Activities" });
		expect(
			within(card).getByRole("row", {
				name: /^Issued, API ≥ ₱36,000 per case /,
			}),
		).toBeInTheDocument();
		expect(
			within(card).getByRole("row", {
				name: /^Career previews attended, on 10 different days /,
			}),
		).toBeInTheDocument();
	});

	it("never says APE, only API", () => {
		draw(kash);
		expect(document.body.textContent).not.toMatch(/\bAPE\b/);
	});
});

describe("ChallengePage, a row on client history", () => {
	const doctors: ChallengeDetail = {
		...running,
		rows: [
			...running.rows,
			{
				...(running.rows[0] as ChallengeDetail["rows"][number]),
				id: "row-3",
				funnelStep: "submitted",
				pointsEach: 30,
				forEveryN: null,
				dailyCap: null,
				client: {
					occupationId: "doctor",
					reachedStep: "presented",
					neverStep: "closed",
					idleDays: 60,
				},
			},
		],
	};
	// the read carries no alias; one leaked into it would still have nowhere to be drawn
	const leaked = {
		rowId: "row-3",
		clients: 47,
		agents: 9,
		occupations: [
			{ occupation: "Doctor", clients: 45 },
			{ occupation: null, clients: 2 },
		],
		alias: "Doc from the gym",
		clientIds: ["4b0c1e2f-8a7d-4c3b-9e15-6d2a7f0b3c48"],
	} as RowClientCount;

	const activityRow = (name: string) => {
		const table = within(screen.getByRole("region", { name: "Activities" }));
		const row = table
			.getAllByRole("row")
			.find((one) => one.textContent?.startsWith(name));
		if (row === undefined) throw new Error(`no row ${name}`);
		return row;
	};

	it("counts the unit's clients it pays for, the agents holding them and their occupations", () => {
		draw(doctors, "2026-04-09", [leaked]);

		const row = activityRow("Submitted");
		expect(row).toHaveTextContent(
			"47 clients match across the unit today, held by 9 agents.",
		);
		expect(
			within(within(row).getByRole("list", { name: "Their occupations" }))
				.getAllByRole("listitem")
				.map((item) => item.textContent),
		).toEqual(["Doctor 45", "No occupation 2"]);
		expect(row).toHaveTextContent(
			"Submitted, Doctor, presented, never closed, quiet 60+ days",
		);
	});

	it("never draws a client's alias or id", () => {
		draw(doctors, "2026-04-09", [leaked]);

		expect(document.body.textContent).not.toContain("Doc from the gym");
		expect(document.body.textContent).not.toContain("4b0c1e2f");
	});

	it("says so when no client of the unit matches", () => {
		draw(doctors, "2026-04-09", [
			{ rowId: "row-3", clients: 0, agents: 0, occupations: [] },
		]);

		expect(activityRow("Submitted")).toHaveTextContent(
			"No client of the unit matches it today.",
		);
	});

	it("counts nothing on a row that pays for any client", () => {
		draw(doctors, "2026-04-09", [leaked]);

		expect(activityRow("Approached")).not.toHaveTextContent(/match/);
	});
});

describe("ChallengePage, its page presses", () => {
	it("sets edit and delete on the crumb row, after the crumb you are on", () => {
		draw(running);
		const nav = screen.getByRole("navigation", { name: "breadcrumb" });
		const row = nav.parentElement as HTMLElement;
		expect(
			Array.from(
				row.querySelectorAll("a, button"),
				(press) => press.textContent,
			),
		).toEqual(["Challenges", "Edit challenge", "Delete challenge"]);
	});

	it("keeps each press named in words while a phone draws only its icon", () => {
		draw(running);
		expect(
			screen.getByRole("link", { name: "Edit challenge" }),
		).toHaveAttribute("href", "/challenges/c1/compose");
		const press = screen.getByRole("button", { name: "Delete challenge" });
		expect(press.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
		expect(within(press).getByText("Delete challenge")).toHaveClass(
			"max-sm:sr-only",
		);
	});
});

describe("ChallengePage, deleting it", () => {
	const TITLE = "Delete “April Running Man”?";

	const open = async (onDelete: () => Promise<ChallengeWriteResult>) => {
		const user = userEvent.setup();
		draw(running, "2026-04-09", [], onDelete);
		await user.click(screen.getByRole("button", { name: "Delete challenge" }));
		return { user, dialog: screen.getByRole("dialog", { name: TITLE }) };
	};

	it("draws the press and its confirm in the danger colour", async () => {
		const user = userEvent.setup();
		draw(running);
		const press = screen.getByRole("button", { name: "Delete challenge" });
		expect(press).toHaveAttribute("data-variant", "destructive");
		await user.click(press);
		const dialog = screen.getByRole("dialog", { name: TITLE });
		expect(
			within(dialog).getByRole("button", { name: "Delete challenge" }),
		).toHaveAttribute("data-variant", "destructive");
	});

	it("asks first, naming the challenge and what goes with it", async () => {
		const onDelete = vi.fn(async () => ({ ok: true as const }));
		const { dialog } = await open(onDelete);
		expect(dialog).toHaveAccessibleDescription(
			"Its rows, groups and standings go with it. This can’t be undone.",
		);
		expect(onDelete).not.toHaveBeenCalled();
	});

	it("deletes it on the confirm", async () => {
		const onDelete = vi.fn(async () => ({ ok: true as const }));
		const { user, dialog } = await open(onDelete);
		await user.click(
			within(dialog).getByRole("button", { name: "Delete challenge" }),
		);
		expect(onDelete).toHaveBeenCalledOnce();
	});

	it("keeps it on Keep it", async () => {
		const onDelete = vi.fn(async () => ({ ok: true as const }));
		const { user, dialog } = await open(onDelete);
		await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(onDelete).not.toHaveBeenCalled();
	});

	it("draws a refusal in the dialog and keeps it open", async () => {
		const { user, dialog } = await open(async () => ({
			ok: false,
			reason: "agent_seat",
		}));
		await user.click(
			within(dialog).getByRole("button", { name: "Delete challenge" }),
		);
		expect(
			await within(dialog).findByText(
				"Only the unit manager composes challenges.",
			),
		).toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: TITLE })).toBeInTheDocument();
	});
});
