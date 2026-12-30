// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type { ChallengeRowDetail } from "@/challenge/compose-challenge.server";
import { stackListItems } from "@/testing/list-rects";
import { dayButton, pickRange, pressDay } from "@/testing/pick-range";
import {
	ChallengeComposer,
	type ChallengeComposerProps,
} from "./challenge-composer";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const catalogue: CatalogueCategory[] = [
	{
		id: "adv",
		name: "Advertisement",
		activities: [
			{
				id: "booth",
				name: "Booth",
				recordedBy: "unit",
				defaultPoints: 7,
				axes: [
					{
						axis: null,
						variants: [
							{ id: "booth-table-top", name: "table top", defaultPoints: 20 },
							{ id: "booth-sales", name: "sales booth", defaultPoints: null },
						],
					},
				],
			},
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: "where",
						variants: [
							{
								id: "post-where-fb-wall",
								name: "FB wall",
								defaultPoints: null,
							},
						],
					},
					{
						axis: "what for",
						variants: [
							{ id: "post-for-branding", name: "branding", defaultPoints: 5 },
						],
					},
				],
			},
		],
	},
	{
		id: "prod",
		name: "Productivity",
		activities: [
			{
				id: "client-servicing",
				name: "Client servicing",
				recordedBy: "agent",
				defaultPoints: 10,
				axes: [],
			},
			{
				id: "practice",
				name: "Practice meeting",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [],
			},
		],
	},
];

const occupations = [
	{ id: "doctor", name: "Doctor" },
	{ id: "nurse", name: "Nurse" },
];

const approachRow: ChallengeRowDetail = {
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
};

function setup(overrides: Partial<ChallengeComposerProps> = {}) {
	const props: ChallengeComposerProps = {
		challenge: {
			id: "c1",
			title: "April Running Man",
			startDate: "2026-04-01",
			endDate: "2026-04-15",
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
			groups: [],
			rows: [],
			members: [],
		},
		catalogue,
		occupations,
		candidates: [
			{ agentCode: "70180023", name: "Alex Reyes" },
			{ agentCode: "70180024", name: "Bea Santos" },
		],
		// before the april window: upcoming, so both dates move and no dial rescores
		today: "2026-03-20",
		backLink: <a href="/challenges/c1">April Running Man</a>,
		doneLink: <a href="/challenges/c1">Done</a>,
		onRetitle: vi.fn(async () => ({ ok: true as const })),
		onMoveWindow: vi.fn(async () => ({ ok: true as const })),
		onSetMembers: vi.fn(async () => ({ ok: true as const })),
		onAddRow: vi.fn(async () => ({ ok: true as const, id: "new" })),
		onEditRow: vi.fn(async () => ({ ok: true as const })),
		onRemoveRow: vi.fn(async () => ({ ok: true as const })),
		onSetGoal: vi.fn(async () => ({ ok: true as const })),
		onSetPrize: vi.fn(async () => ({ ok: true as const })),
		onSetFirstDays: vi.fn(async () => ({ ok: true as const })),
		onAddGroup: vi.fn(async () => ({ ok: true as const, id: "g-new" })),
		onRenameGroup: vi.fn(async () => ({ ok: true as const })),
		onOrderGroups: vi.fn(async () => ({ ok: true as const })),
		onRemoveGroup: vi.fn(async () => ({ ok: true as const })),
		onMoveRow: vi.fn(async () => ({ ok: true as const })),
		onAddRowOnTheSpot: vi.fn(async () => ({
			ok: true as const,
			rowId: "row-new",
			activityTypeId: "morning-huddle",
		})),
		...overrides,
	};
	render(<ChallengeComposer {...props} />);
	return { props, user: userEvent.setup() };
}

async function openAdd(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Add activity" }));
	return screen.getByRole("dialog", { name: "Add activity" });
}

describe("ChallengeComposer", () => {
	it("heads the page with the trail's last crumb, after the challenge it edits", () => {
		setup();
		const trail = screen.getByRole("navigation", { name: "breadcrumb" });
		expect(trail).toHaveTextContent(/^April Running Man\/Edit$/);
		expect(
			within(trail).getByRole("heading", { level: 1, name: "Edit" }),
		).toBeVisible();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});

	it("offers no copy control: a new challenge copies from the list's modal alone", () => {
		setup();
		for (const role of ["button", "link", "menuitem"] as const)
			expect(
				screen.queryByRole(role, { name: /copy|duplicate/i }),
			).not.toBeInTheDocument();
		expect(document.body.textContent).not.toMatch(/\bcopy\b/i);
	});

	it("starts with an empty row table that says what to do", () => {
		setup();
		const rows = screen.getByRole("region", { name: "Activities and points" });
		expect(within(rows).getByText(/No rows yet/)).toBeInTheDocument();
		expect(within(rows).queryByRole("list")).toBeNull();
	});

	it("opens an unpriced base with an empty points blank, never a 0, under a 5 placeholder", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "Practice meeting" }),
		);

		const points = within(dialog).getByRole("textbox", { name: "Points each" });
		expect(points).toHaveValue("");
		expect(points).toHaveAttribute("placeholder", "5");
		expect(
			within(dialog).getByRole("textbox", { name: "For every" }),
		).toHaveAttribute("placeholder", "1");
		expect(within(dialog).getByText("pts every")).toBeVisible();
		expect(within(dialog).queryByText(/pts for every/)).toBeNull();
		// nothing is previewed until the row is priced, and nothing says it is not
		expect(within(dialog).queryByText(/^\d[\d,]* pts? every /)).toBeNull();
		expect(within(dialog).queryByText(/priced/i)).toBeNull();

		// the um cannot save it until it is priced
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(points).toHaveAttribute("aria-invalid", "true");
		expect(points.getAttribute("aria-describedby")).toBeTruthy();
		expect(points).not.toHaveAccessibleDescription("");
		expect(props.onAddRow).not.toHaveBeenCalled();
	});

	it("prices a variant from its own default over its activity's", async () => {
		const { user } = setup();
		const dialog = await openAdd(user);
		const points = within(dialog).getByRole("textbox", { name: "Points each" });

		await user.click(within(dialog).getByRole("radio", { name: "Booth" }));
		expect(points).toHaveValue("7");
		await user.click(within(dialog).getByRole("radio", { name: "table top" }));
		expect(points).toHaveValue("20");
		// an unpriced variant falls back to the activity's price
		await user.click(
			within(dialog).getByRole("radio", { name: "sales booth" }),
		);
		expect(points).toHaveValue("7");
	});

	it("prices an activity with no variant from the activity itself", async () => {
		const { user } = setup();
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "Client servicing" }),
		);
		expect(
			within(dialog).getByRole("textbox", { name: "Points each" }),
		).toHaveValue("10");
	});

	it("keeps a price the um typed when the next pick has none to offer", async () => {
		const { user } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		const points = within(dialog).getByRole("textbox", { name: "Points each" });
		await user.type(points, "3");
		await user.click(within(dialog).getByRole("radio", { name: "FB wall" }));
		expect(points).toHaveValue("3");
	});

	it("adds a row with every dial set, caps in points", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Approached" }));
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"10",
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "For every" }),
			"25",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add max a day" }),
		);
		// the press hands its line the focus, so the um types straight on
		const daily = within(dialog).getByRole("textbox", {
			name: "Max points a day",
		});
		expect(daily).toHaveFocus();
		await user.type(daily, "10");
		await user.click(
			within(dialog).getByRole("button", { name: "Add max in total" }),
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "Max points in total" }),
			"100",
		);
		// the cap is shown in what it pays for, so the um sees whether it says what he meant
		expect(within(dialog).getByText("Up to 25 a day.")).toBeInTheDocument();
		expect(within(dialog).getByText("Up to 250 in all.")).toBeInTheDocument();
		expect(
			within(dialog).getByText(
				"10 pts every 25 Approached (max 10 pts a day, 100 pts in total)",
			),
		).toBeInTheDocument();

		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith({
			base: { funnelStep: "approached" },
			pointsEach: 10,
			forEveryN: 25,
			dailyCap: 10,
			totalCap: 100,
			rule: { countDays: false, minApi: null },
			client: null,
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("previews the row as the poster words it, its details beside it", async () => {
		const { user } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		await user.click(within(dialog).getByRole("radio", { name: "FB wall" }));
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"3",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add max a day" }),
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "Max points a day" }),
			"6",
		);
		const line = within(dialog).getByText("3 pts every Post (max 6 pts a day)");
		expect(line.parentElement).toHaveTextContent("FB wall");
	});

	it("takes a ceiling back off, emptied, and offers its press again", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Approached" }));
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"10",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add max a day" }),
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "Max points a day" }),
			"10",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Remove max a day" }),
		);
		expect(
			within(dialog).queryByRole("textbox", { name: "Max points a day" }),
		).toBeNull();
		expect(
			within(dialog).getByRole("button", { name: "Add max a day" }),
		).toHaveFocus();
		expect(within(dialog).getByText("10 pts every Approached")).toBeVisible();

		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith(
			expect.objectContaining({ dailyCap: null, totalCap: null }),
		);
	});

	it("adds a row with no dial but its points, narrowed to one variant", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		await user.click(within(dialog).getByRole("radio", { name: "branding" }));
		expect(
			within(dialog).getByRole("textbox", { name: "Points each" }),
		).toHaveValue("5");
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith({
			base: { activityTypeId: "post", variantIds: ["post-for-branding"] },
			pointsEach: 5,
			forEveryN: null,
			dailyCap: null,
			totalCap: null,
			rule: { countDays: false, minApi: null },
			client: null,
		});
		expect(toasted).toHaveBeenCalledExactlyOnceWith("Row added.");
	});

	it("refuses a row with nothing picked, at the list", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			within(dialog).getByText("Pick what the row pays for."),
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("radio", { name: "Approached" }),
		).toHaveFocus();
		expect(props.onAddRow).not.toHaveBeenCalled();
	});

	it("draws a refused add beside its press and keeps the dialog open", async () => {
		const { user } = setup({
			onAddRow: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_activity" as const,
			})),
		});
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "Client servicing" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			await within(dialog).findByText("That activity is gone. Pick another."),
		).toBeInTheDocument();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("edits a row in place and writes once focus leaves it", async () => {
		const { user, props } = setup({
			challenge: {
				id: "c1",
				title: "April Running Man",
				startDate: "2026-04-01",
				endDate: "2026-04-15",
				goal: null,
				prize: null,
				firstDaysFromCoded: null,
				groups: [],
				rows: [approachRow],
				members: [],
			},
		});
		const points = screen.getByRole("textbox", {
			name: "Points each Approached",
		});
		expect(points).toHaveValue("10");
		expect(
			screen.getByRole("textbox", { name: "Total cap, pts Approached" }),
		).toHaveValue("");
		await user.clear(points);
		await user.type(points, "12");
		await user.tab();
		expect(props.onEditRow).not.toHaveBeenCalled();
		await user.click(document.body);
		expect(props.onEditRow).toHaveBeenCalledWith("row-1", {
			pointsEach: 12,
			forEveryN: 25,
			dailyCap: 10,
			totalCap: null,
			variantIds: [],
			rule: { countDays: false, minApi: null },
		});
	});

	it("sets the members from the ticked list", async () => {
		const { user, props } = setup();
		await user.click(
			screen.getByRole("button", { name: "Members Nobody yet" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Members" });
		await user.click(
			within(dialog).getByRole("checkbox", { name: "Bea Santos" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onSetMembers).toHaveBeenCalledWith(["70180024"]);
	});

	it("saves only what changed of the title and dates", async () => {
		const { user, props } = setup();
		const title = screen.getByRole("textbox", { name: "Title" });
		await user.clear(title);
		await user.type(title, "May Running Man");
		await user.click(
			within(screen.getByRole("region", { name: "Basics" })).getByRole(
				"button",
				{ name: "Save" },
			),
		);
		expect(props.onRetitle).toHaveBeenCalledWith("May Running Man");
		expect(props.onMoveWindow).not.toHaveBeenCalled();
	});
});

const postRow: ChallengeRowDetail = {
	...approachRow,
	id: "row-2",
	funnelStep: null,
	activityTypeId: "post",
	activityName: "Post",
	pointsEach: 1,
	forEveryN: null,
	dailyCap: null,
	groupId: "g-att",
};

const kash = {
	id: "c1",
	title: "Rookie KASH Passport",
	startDate: "2026-04-01",
	endDate: "2026-04-30",
	goal: { points: 10 },
	prize: "Buffet treat",
	firstDaysFromCoded: null,
	groups: [
		{ id: "g-know", name: "Knowledge" },
		{ id: "g-att", name: "Attitude" },
	],
	rows: [approachRow, postRow],
	members: [],
};

/**
 * a row's group picked by keyboard: under jsdom a pointer pick in one test leaves the next test's
 * radix select trigger deaf to a pointer press
 */
async function pick(
	user: ReturnType<typeof userEvent.setup>,
	box: string,
	option: string,
) {
	screen.getByRole("combobox", { name: box }).focus();
	await user.keyboard("{Enter}");
	await user.click(await screen.findByRole("option", { name: option }));
}

const goalCard = () => screen.getByRole("region", { name: "Goal and prize" });

describe("ChallengeComposer, goal and prize", () => {
	const pointsBox = (card: HTMLElement) =>
		within(card).getByRole("textbox", { name: "Goal per agent, pts" });

	it("sets the goal as points alone, with no choice of whose, and leaves the prize it did not touch unwritten", async () => {
		const { user, props } = setup();
		const card = goalCard();
		expect(within(card).queryByRole("radio")).toBeNull();
		expect(within(card).queryByText("Goal for")).toBeNull();
		await user.type(pointsBox(card), "3000");
		await user.click(within(card).getByRole("button", { name: "Save" }));
		expect(props.onSetGoal).toHaveBeenCalledWith({ points: 3000 });
		expect(props.onSetPrize).not.toHaveBeenCalled();
	});

	it("sets the goal and the prize in the um words", async () => {
		const { user, props } = setup();
		const card = goalCard();
		await user.type(pointsBox(card), "40");
		await user.type(
			within(card).getByRole("textbox", { name: "Prize" }),
			"  Buffet treat ",
		);
		await user.click(within(card).getByRole("button", { name: "Save" }));
		expect(props.onSetGoal).toHaveBeenCalledWith({ points: 40 });
		expect(props.onSetPrize).toHaveBeenCalledWith("Buffet treat");
	});

	it("refuses points that are no whole number above 0, at the box", async () => {
		const { user, props } = setup();
		const card = goalCard();
		await user.type(pointsBox(card), "0");
		await user.click(within(card).getByRole("button", { name: "Save" }));
		expect(
			within(card).getByText(
				"Enter the goal in points, a whole number above 0",
			),
		).toBeInTheDocument();
		expect(pointsBox(card)).toHaveFocus();
		expect(props.onSetGoal).not.toHaveBeenCalled();
	});

	it("opens on the stored goal, and clears a goal and a prize when their boxes are emptied", async () => {
		const { user, props } = setup({ challenge: kash });
		const card = goalCard();
		expect(pointsBox(card)).toHaveValue("10");
		await user.clear(pointsBox(card));
		await user.clear(within(card).getByRole("textbox", { name: "Prize" }));
		await user.click(within(card).getByRole("button", { name: "Save" }));
		expect(props.onSetGoal).toHaveBeenCalledWith(null);
		expect(props.onSetPrize).toHaveBeenCalledWith(null);
	});

	it("draws a refused goal beside its press", async () => {
		const { user } = setup({
			onSetGoal: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_challenge" as const,
			})),
		});
		const card = goalCard();
		await user.type(pointsBox(card), "5");
		await user.click(within(card).getByRole("button", { name: "Save" }));
		expect(
			await within(card).findByText(
				"That challenge is gone. Go back to Challenges.",
			),
		).toBeInTheDocument();
	});
});

describe("ChallengeComposer, groups", () => {
	it("keeps one flat list, with no group box, on a challenge without groups", () => {
		setup({ challenge: { ...kash, groups: [], rows: [approachRow] } });
		const rows = screen.getByRole("region", { name: "Activities and points" });
		expect(within(rows).queryByRole("heading", { level: 3 })).toBeNull();
		expect(within(rows).queryByRole("combobox")).toBeNull();
		expect(
			within(rows).getByRole("button", { name: "Add group" }),
		).toBeInTheDocument();
	});

	it("draws each group over its rows in order, an empty one saying so, and an ungrouped row under No group at the foot", () => {
		setup({ challenge: kash });
		const rows = screen.getByRole("region", { name: "Activities and points" });
		expect(
			within(rows)
				.getAllByRole("heading", { level: 3 })
				.map((heading) => heading.textContent),
		).toEqual(["Knowledge", "Attitude", "No group"]);
		expect(
			within(rows).getByText(/Nothing under Knowledge yet/),
		).toBeInTheDocument();
		expect(
			within(rows).getByRole("combobox", { name: "Group Post" }),
		).toHaveTextContent("Attitude");
		expect(
			within(rows).getByRole("combobox", { name: "Group Approached" }),
		).toHaveTextContent("No group");
	});

	it("moves a row under a group, and out of every group", async () => {
		const { user, props } = setup({ challenge: kash });
		await pick(user, "Group Approached", "Knowledge");
		expect(props.onMoveRow).toHaveBeenCalledWith("row-1", "g-know");

		await pick(user, "Group Post", "No group");
		expect(props.onMoveRow).toHaveBeenLastCalledWith("row-2", null);
	});

	it("draws a refused move on the row", async () => {
		const { user } = setup({
			challenge: kash,
			onMoveRow: vi.fn(async () => ({
				ok: false as const,
				reason: "group_not_on_challenge" as const,
			})),
		});
		await pick(user, "Group Approached", "Knowledge");
		expect(
			await screen.findByText(
				"That group is gone. Reload to see the challenge.",
			),
		).toBeInTheDocument();
	});

	it("adds a group, and draws a name the challenge holds at the box", async () => {
		const { user, props } = setup({
			challenge: kash,
			onAddGroup: vi.fn(async () => ({
				ok: false as const,
				reason: "duplicate_name" as const,
				held: { id: "g-att", name: "Attitude" },
			})),
		});
		await user.click(screen.getByRole("button", { name: "Add group" }));
		const dialog = screen.getByRole("dialog", { name: "Add a group" });
		const name = within(dialog).getByRole("textbox", { name: "Group" });
		await user.type(name, "attitude");
		await user.click(within(dialog).getByRole("button", { name: "Add group" }));
		expect(props.onAddGroup).toHaveBeenCalledWith("attitude");
		expect(
			await within(dialog).findByText(
				"This challenge already has a group “Attitude”.",
			),
		).toBeInTheDocument();
		expect(name).toHaveFocus();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("says a group it added was added", async () => {
		const { user, props } = setup({ challenge: kash });
		await user.click(screen.getByRole("button", { name: "Add group" }));
		const dialog = screen.getByRole("dialog", { name: "Add a group" });
		await user.type(
			within(dialog).getByRole("textbox", { name: "Group" }),
			"Skills",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add group" }));
		expect(props.onAddGroup).toHaveBeenCalledWith("Skills");
		expect(toasted).toHaveBeenCalledExactlyOnceWith("“Skills” added.");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("renames a group from its heading", async () => {
		const { user, props } = setup({ challenge: kash });
		await user.click(screen.getByRole("button", { name: "Rename Attitude" }));
		const dialog = screen.getByRole("dialog", { name: "Rename Attitude" });
		const name = within(dialog).getByRole("textbox", { name: "Group" });
		await user.clear(name);
		await user.type(name, "Attitude and faith");
		await user.click(within(dialog).getByRole("button", { name: "Rename" }));
		expect(props.onRenameGroup).toHaveBeenCalledWith(
			"g-att",
			"Attitude and faith",
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("draws a vanished group refused at the rename press", async () => {
		const { user } = setup({
			challenge: kash,
			onRenameGroup: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_group" as const,
			})),
		});
		await user.click(screen.getByRole("button", { name: "Rename Knowledge" }));
		const dialog = screen.getByRole("dialog", { name: "Rename Knowledge" });
		await user.type(
			within(dialog).getByRole("textbox", { name: "Group" }),
			"s",
		);
		await user.click(within(dialog).getByRole("button", { name: "Rename" }));
		expect(
			await within(dialog).findByText(
				"That group is gone. Reload to see the challenge.",
			),
		).toBeInTheDocument();
	});

	describe("dragging a group", () => {
		beforeEach(() => {
			stackListItems();
		});
		afterEach(() => {
			vi.restoreAllMocks();
		});

		/** lifts a group by its handle from the keyboard, moves it one place, and drops it */
		async function drag(
			user: ReturnType<typeof userEvent.setup>,
			name: string,
			way: "{ArrowUp}" | "{ArrowDown}",
		) {
			const handle = screen.getByRole("button", { name: `Reorder ${name}` });
			handle.focus();
			await user.keyboard(" ");
			await user.keyboard(way);
			await user.keyboard(" ");
		}

		const headings = () =>
			within(screen.getByRole("region", { name: "Activities and points" }))
				.getAllByRole("heading", { level: 3 })
				.map((heading) => heading.textContent);

		it("sends every group in the order it was dropped in, drawn at once", async () => {
			const { user, props } = setup({ challenge: kash });
			await drag(user, "Knowledge", "{ArrowDown}");
			expect(props.onOrderGroups).toHaveBeenCalledWith(["g-att", "g-know"]);
			expect(headings()).toEqual(["Attitude", "Knowledge", "No group"]);
		});

		it("says the groups changed when the order was read stale, and puts them back", async () => {
			const { user } = setup({
				challenge: kash,
				onOrderGroups: vi.fn(async () => ({
					ok: false as const,
					reason: "groups_changed" as const,
				})),
			});
			await drag(user, "Attitude", "{ArrowUp}");
			expect(
				await screen.findByText(
					"The groups changed since this page loaded. Reload and try again.",
				),
			).toBeInTheDocument();
			expect(headings()).toEqual(["Knowledge", "Attitude", "No group"]);
		});

		it("draws no handle on a lone group", () => {
			setup({ challenge: { ...kash, groups: kash.groups.slice(0, 1) } });
			expect(screen.queryByRole("button", { name: /^Reorder / })).toBeNull();
		});
	});

	it("removes a group saying its rows stay, behind a press that reads as no deletion", async () => {
		const { user, props } = setup({ challenge: kash });
		await user.click(
			screen.getByRole("button", { name: "Remove the Attitude group" }),
		);
		const dialog = screen.getByRole("dialog", {
			name: "Remove the Attitude group?",
		});
		expect(
			within(dialog).getByText(
				"Its row stays in the challenge, under No group.",
			),
		).toBeInTheDocument();
		const press = within(dialog).getByRole("button", { name: "Remove group" });
		expect(press).not.toHaveClass("bg-destructive");
		await user.click(press);
		expect(props.onRemoveGroup).toHaveBeenCalledWith("g-att");
	});

	it("confirms row removal with comma-separated details and calls onRemoveRow", async () => {
		const postRow: ChallengeRowDetail = {
			...approachRow,
			id: "row-post",
			funnelStep: null,
			activityTypeId: "post",
			activityName: "Post",
			variants: [
				{ id: "post-where-fb-wall", name: "FB wall" },
				{ id: "post-for-branding", name: "branding" },
			],
		};
		const { user, props } = setup({
			challenge: { ...kash, groups: [], rows: [postRow] },
		});
		const [removePress] = screen.getAllByRole("button", {
			name: "Remove Post",
		});
		await user.click(removePress as HTMLElement);
		const dialog = screen.getByRole("dialog", {
			name: "Remove Post, FB wall, branding?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Remove" }));
		expect(props.onRemoveRow).toHaveBeenCalledWith("row-post");
	});

	it("draws a row's remove press in the danger colour, and a group's plain", () => {
		setup({ challenge: kash });
		const rowPresses = screen.getAllByRole("button", {
			name: /^Remove (?!the )/,
		});
		expect(rowPresses.length).toBeGreaterThan(0);
		for (const press of rowPresses)
			expect(press).toHaveAttribute("data-variant", "destructive");
		expect(
			screen.getByRole("button", { name: "Remove the Attitude group" }),
		).toHaveAttribute("data-variant", "ghost");
	});

	it("draws a vanished group refused in the remove dialog", async () => {
		const { user } = setup({
			challenge: kash,
			onRemoveGroup: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_group" as const,
			})),
		});
		await user.click(
			screen.getByRole("button", { name: "Remove the Knowledge group" }),
		);
		const dialog = screen.getByRole("dialog", {
			name: "Remove the Knowledge group?",
		});
		await user.click(
			within(dialog).getByRole("button", { name: "Remove group" }),
		);
		expect(
			await within(dialog).findByText(
				"That group is gone. Reload to see the challenge.",
			),
		).toBeInTheDocument();
	});
});

async function makeHuddle(
	user: ReturnType<typeof userEvent.setup>,
	dialog: HTMLElement,
) {
	await user.click(within(dialog).getByRole("radio", { name: "New activity" }));
	await user.type(
		within(dialog).getByRole("textbox", { name: "Name" }),
		"Morning huddle",
	);
	await user.click(within(dialog).getByRole("combobox", { name: "Category" }));
	await user.click(await screen.findByRole("option", { name: "Productivity" }));
	await user.click(within(dialog).getByRole("radio", { name: "The unit" }));
	await user.type(
		within(dialog).getByRole("textbox", { name: "Points each" }),
		"2",
	);
}

describe("ChallengeComposer, a row on an activity made here", () => {
	it("makes the activity in the unit's catalogue and adds the row on it", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await makeHuddle(user, dialog);
		expect(
			within(dialog).getByText(
				/Morning huddle joins Productivity for the whole unit/,
			),
		).toBeInTheDocument();
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRowOnTheSpot).toHaveBeenCalledWith({
			activity: {
				name: "Morning huddle",
				categoryId: "prod",
				recordedBy: "unit",
			},
			pointsEach: 2,
			forEveryN: null,
			dailyCap: null,
			totalCap: null,
			rule: { countDays: false },
		});
		expect(props.onAddRow).not.toHaveBeenCalled();
		expect(props.onMoveRow).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("asks for the name, the category and who logs it before making anything", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "New activity" }),
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"2",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(within(dialog).getByText("Enter a name")).toBeInTheDocument();
		expect(within(dialog).getByText("Pick a category")).toBeInTheDocument();
		expect(within(dialog).getByText("Say who logs it")).toBeInTheDocument();
		expect(within(dialog).getByRole("textbox", { name: "Name" })).toHaveFocus();
		expect(props.onAddRowOnTheSpot).not.toHaveBeenCalled();
	});

	it("names the activity the category already holds and offers it instead", async () => {
		const { user } = setup({
			onAddRowOnTheSpot: vi.fn(async () => ({
				ok: false as const,
				reason: "duplicate_name" as const,
				held: { id: "practice", name: "Practice meeting" },
			})),
		});
		const dialog = await openAdd(user);
		await makeHuddle(user, dialog);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			await within(dialog).findByText(
				"Productivity already has “Practice meeting”.",
			),
		).toBeInTheDocument();
		await user.click(
			within(dialog).getByRole("button", {
				name: "Use Practice meeting instead",
			}),
		);
		expect(
			within(dialog).getByRole("radio", { name: "Practice meeting" }),
		).toBeChecked();
	});

	it("draws a vanished category at its picker", async () => {
		const { user } = setup({
			onAddRowOnTheSpot: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_category" as const,
			})),
		});
		const dialog = await openAdd(user);
		await makeHuddle(user, dialog);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			await within(dialog).findByText("That category is gone. Pick another."),
		).toBeInTheDocument();
	});

	it("places the new row under the group picked, as a second write", async () => {
		const { user, props } = setup({ challenge: kash });
		const dialog = await openAdd(user);
		await makeHuddle(user, dialog);
		await user.click(within(dialog).getByRole("combobox", { name: "Group" }));
		await user.click(await screen.findByRole("option", { name: "Attitude" }));
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onMoveRow).toHaveBeenCalledWith("row-new", "g-att");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("says a row landed but not under its group, and offers only Close", async () => {
		const { user, props } = setup({
			challenge: kash,
			onMoveRow: vi.fn(async () => ({
				ok: false as const,
				reason: "group_not_on_challenge" as const,
			})),
		});
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "Client servicing" }),
		);
		await user.click(within(dialog).getByRole("combobox", { name: "Group" }));
		await user.click(await screen.findByRole("option", { name: "Knowledge" }));
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledTimes(1);
		expect(
			await within(dialog).findByText(
				"The row is added, in no group. It didn’t go under Knowledge: That group is gone. Reload to see the challenge.",
			),
		).toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Add row" }),
		).toBeNull();
		// the footer press, beside the dialog's own corner close
		expect(
			within(dialog).getAllByRole("button", { name: "Close" }),
		).toHaveLength(2);
		expect(toasted).not.toHaveBeenCalled();
	});
});

const issuedRow: ChallengeRowDetail = {
	...approachRow,
	id: "row-3",
	funnelStep: "issued",
	pointsEach: 1,
	forEveryN: null,
	dailyCap: null,
	rule: { countDays: false, minApi: 3_600_000 },
};

const composed = (
	rows: ChallengeRowDetail[],
	firstDaysFromCoded: number | null = null,
) => ({
	id: "c1",
	title: "Rookie KASH Passport",
	startDate: "2026-04-01",
	endDate: "2026-04-30",
	goal: null,
	prize: null,
	firstDaysFromCoded,
	groups: [],
	rows,
	members: [],
});

const minApiBox = (scope: HTMLElement) =>
	within(scope).queryByRole("textbox", { name: "Minimum API per case" });

describe("ChallengeComposer, what counts on a row", () => {
	it("adds a row narrowed to a detail on each of two questions, all of them to hold", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		const details = within(dialog).getByRole("group", { name: "Details" });
		expect(details).toHaveAccessibleDescription(
			"Pick none to pay for any Post. Pick several and all of them must be true.",
		);
		await user.click(within(details).getByRole("radio", { name: "branding" }));
		await user.click(within(details).getByRole("radio", { name: "FB wall" }));
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith(
			expect.objectContaining({
				// in the catalogue's order, whatever order they were pressed in
				base: {
					activityTypeId: "post",
					variantIds: ["post-where-fb-wall", "post-for-branding"],
				},
			}),
		);
	});

	it("takes a detail back off when its press is pressed again", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		await user.click(within(dialog).getByRole("radio", { name: "FB wall" }));
		await user.click(within(dialog).getByRole("radio", { name: "branding" }));
		await user.click(within(dialog).getByRole("radio", { name: "FB wall" }));
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith(
			expect.objectContaining({
				base: { activityTypeId: "post", variantIds: ["post-for-branding"] },
			}),
		);
	});

	it("counts career preview sign-ups as a step with no details and no API floor", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(
			within(dialog).getByRole("radio", { name: "Career previews attended" }),
		);
		expect(
			within(dialog).getByText(
				"Counts each recruit who signed up from the member’s own link or QR, on the day they signed up. Invite taps don’t count.",
			),
		).toBeInTheDocument();
		expect(within(dialog).queryByRole("group", { name: "Details" })).toBeNull();
		expect(minApiBox(dialog)).toBeNull();
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"1",
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "For every" }),
			"10",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith({
			base: { funnelStep: "career-preview" },
			pointsEach: 1,
			forEveryN: 10,
			dailyCap: null,
			totalCap: null,
			rule: { countDays: false, minApi: null },
			client: null,
		});
	});

	it("sends counted days and an API floor typed in pesos as centavos", async () => {
		const { user, props } = setup({ challenge: composed([], 30) });
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Issued" }));
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"1",
		);
		await user.type(
			within(dialog).getByRole("textbox", { name: "For every" }),
			"5",
		);
		const count = within(dialog).getByRole("checkbox", {
			name: "Count each day once",
		});
		await user.click(count);
		expect(count).toHaveAccessibleDescription(
			"Several on one day count as one, so for every 5 is 5 different days.",
		);
		const floor = minApiBox(dialog);
		if (floor === null) throw new Error("an issued row takes a floor");
		await user.type(floor, "36,000");

		// the preview reads as the row will, the challenge's window included
		const preview = within(dialog).getByText(
			"1 pt every 5 Issued",
		).parentElement;
		if (preview === null) throw new Error("no preview");
		for (const chip of [
			"on 5 different days",
			"API ≥ ₱36,000 per case",
			"first 30 days from coded",
		])
			expect(within(preview).getByText(chip)).toBeInTheDocument();

		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith({
			base: { funnelStep: "issued" },
			pointsEach: 1,
			forEveryN: 5,
			dailyCap: null,
			totalCap: null,
			rule: { countDays: true, minApi: 3_600_000 },
			client: null,
		});
	});

	it("asks for a floor it can read before adding anything", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Issued" }));
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"1",
		);
		const floor = minApiBox(dialog);
		if (floor === null) throw new Error("an issued row takes a floor");
		await user.type(floor, "36k");
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(floor).toHaveAttribute("aria-invalid", "true");
		expect(floor).toHaveAccessibleDescription(
			/^Enter the API in pesos, above 0/,
		);
		expect(props.onAddRow).not.toHaveBeenCalled();
	});

	it("offers the floor on an issued row only, and drops one typed before another base was picked", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Issued" }));
		const floor = minApiBox(dialog);
		if (floor === null) throw new Error("an issued row takes a floor");
		await user.type(floor, "36000");
		for (const other of ["Approached", "Post"]) {
			await user.click(within(dialog).getByRole("radio", { name: other }));
			expect(minApiBox(dialog)).toBeNull();
		}
		await user.click(
			within(dialog).getByRole("radio", { name: "Client servicing" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenCalledWith(
			expect.objectContaining({
				rule: { countDays: false, minApi: null },
			}),
		);
	});

	it("sends an on-the-spot row its counted days, and no floor", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await makeHuddle(user, dialog);
		expect(minApiBox(dialog)).toBeNull();
		await user.click(
			within(dialog).getByRole("checkbox", { name: "Count each day once" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRowOnTheSpot).toHaveBeenCalledWith(
			expect.objectContaining({ rule: { countDays: true } }),
		);
	});

	it("draws a detail the activity no longer holds beside the details", async () => {
		const { user } = setup({
			onAddRow: vi.fn(async () => ({
				ok: false as const,
				reason: "variant_not_on_activity" as const,
			})),
		});
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Post" }));
		await user.click(within(dialog).getByRole("radio", { name: "branding" }));
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		const details = within(dialog).getByRole("group", { name: "Details" });
		const refusal =
			"One of those details is no longer on the activity. Reload the page and pick again.";
		expect(await within(details).findByText(refusal)).toBeInTheDocument();
		expect(details).toHaveAccessibleDescription(new RegExp(`${refusal}$`));
		expect(screen.getByRole("dialog", { name: "Add activity" })).toBeTruthy();
	});

	it("draws each row's details as chips, and the challenge's window on every row", () => {
		setup({
			challenge: composed(
				[
					approachRow,
					{
						...postRow,
						groupId: null,
						forEveryN: 5,
						variants: [
							{ id: "post-where-fb-wall", name: "FB wall" },
							{ id: "post-for-branding", name: "branding" },
						],
						rule: { countDays: true, minApi: null },
					},
					issuedRow,
				],
				30,
			),
		});
		const rows = screen.getByRole("region", { name: "Activities and points" });
		const lists = within(rows)
			.getAllByRole("listitem")
			.filter((item) => item.querySelector("form"));
		expect(lists).toHaveLength(3);
		const chipsOf = (row: HTMLElement) =>
			within(row)
				.getAllByRole("listitem")
				.map((chip) => chip.textContent);
		const [approach, post, issued] = lists as [
			HTMLElement,
			HTMLElement,
			HTMLElement,
		];
		expect(chipsOf(approach)).toEqual(["first 30 days from coded"]);
		expect(chipsOf(post)).toEqual([
			"FB wall",
			"branding",
			"on 5 different days",
			"first 30 days from coded",
		]);
		expect(chipsOf(issued)).toEqual([
			"API ≥ ₱36,000 per case",
			"first 30 days from coded",
		]);
		// no remove press on the challenge's own chip: it is set on the challenge, never a row
		expect(
			within(approach).queryByRole("button", { name: /first 30 days/ }),
		).toBeNull();
	});

	it("reads a counted row with no batch as once a day", () => {
		setup({
			challenge: composed([
				{
					...approachRow,
					rule: { countDays: true, minApi: null },
					forEveryN: null,
				},
			]),
		});
		expect(screen.getByText("once a day")).toBeInTheDocument();
	});

	it("edits a row's details, sending them whole with the row's own dials", async () => {
		const { user, props } = setup({
			challenge: composed([
				{
					...postRow,
					groupId: null,
					variants: [{ id: "post-where-fb-wall", name: "FB wall" }],
				},
			]),
		});
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Post" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Post" });
		expect(
			within(dialog).getByRole("radio", { name: "FB wall" }),
		).toHaveAttribute("aria-checked", "true");
		expect(minApiBox(dialog)).toBeNull();
		await user.click(within(dialog).getByRole("radio", { name: "branding" }));
		await user.click(
			within(dialog).getByRole("checkbox", { name: "Count each day once" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onEditRow).toHaveBeenCalledWith("row-2", {
			pointsEach: 1,
			forEveryN: null,
			dailyCap: null,
			totalCap: null,
			variantIds: ["post-where-fb-wall", "post-for-branding"],
			rule: { countDays: true, minApi: null },
			client: null,
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens an issued row's floor in pesos, and clears it when emptied", async () => {
		const { user, props } = setup({ challenge: composed([issuedRow]) });
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Issued" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Issued" });
		const floor = minApiBox(dialog);
		if (floor === null) throw new Error("an issued row takes a floor");
		expect(floor).toHaveValue("36000");
		await user.clear(floor);
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onEditRow).toHaveBeenCalledWith(
			"row-3",
			expect.objectContaining({
				variantIds: [],
				rule: { countDays: false, minApi: null },
			}),
		);
	});

	it("draws a floor refused on a row that is not issued at the floor", async () => {
		const { user } = setup({
			challenge: composed([issuedRow]),
			onEditRow: vi.fn(async () => ({
				ok: false as const,
				reason: "min_api_not_on_issued" as const,
			})),
		});
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Issued" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Issued" });
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		const floor = minApiBox(dialog);
		if (floor === null) throw new Error("an issued row takes a floor");
		expect(
			await within(dialog).findByText(
				"Only an Issued row can have a minimum API per case.",
			),
		).toBeInTheDocument();
		expect(floor).toHaveAttribute("aria-invalid", "true");
		expect(floor).toHaveFocus();
	});

	it("never says APE, only API", async () => {
		const { user } = setup({ challenge: composed([issuedRow], 30) });
		expect(document.body.textContent).not.toMatch(/\bAPE\b/);
		const dialog = await openAdd(user);
		await user.click(within(dialog).getByRole("radio", { name: "Issued" }));
		expect(document.body.textContent).not.toMatch(/\bAPE\b/);
		expect(document.body.textContent).toMatch(/\bAPI\b/);
	});
});

describe("ChallengeComposer, the challenge's first days from coded", () => {
	const limit = () => screen.getByRole("checkbox", { name: /^Only within/ });
	const box = () => screen.getByRole("textbox", { name: "Days after coded" });
	const basicsSave = () =>
		within(screen.getByRole("region", { name: "Basics" })).getByRole("button", {
			name: "Save",
		});

	it("loads a challenge without a limit unticked, its days empty and shut", () => {
		setup();
		expect(limit()).not.toBeChecked();
		expect(box()).toHaveValue("");
		expect(box()).toBeDisabled();
	});

	it("loads a challenge with a limit ticked, holding its days", () => {
		setup({ challenge: composed([], 45) });
		expect(limit()).toBeChecked();
		expect(box()).toHaveValue("45");
		expect(box()).toBeEnabled();
	});

	it("saves no limit while unticked, and writes nothing else", async () => {
		const { user, props } = setup();
		await user.type(screen.getByRole("textbox", { name: "Title" }), " II");
		await user.click(basicsSave());
		expect(props.onRetitle).toHaveBeenCalled();
		expect(props.onSetFirstDays).not.toHaveBeenCalled();
	});

	it("fills 30 when ticked and saves it, writing nothing else", async () => {
		const { user, props } = setup();
		await user.click(limit());
		expect(box()).toHaveValue("30");
		await user.click(basicsSave());
		expect(props.onSetFirstDays).toHaveBeenCalledWith(30);
		expect(props.onRetitle).not.toHaveBeenCalled();
		expect(props.onMoveWindow).not.toHaveBeenCalled();
	});

	it("saves the days as edited", async () => {
		const { user, props } = setup({ challenge: composed([], 30) });
		await user.clear(box());
		await user.type(box(), "60");
		await user.click(basicsSave());
		expect(props.onSetFirstDays).toHaveBeenCalledWith(60);
	});

	it("clears the days when unticked, and saves no limit", async () => {
		const { user, props } = setup({ challenge: composed([], 30) });
		await user.click(limit());
		expect(box()).toHaveValue("");
		expect(box()).toBeDisabled();
		await user.click(basicsSave());
		expect(props.onSetFirstDays).toHaveBeenCalledWith(null);
	});

	it("ticks again from 30, not the days it was unticked from", async () => {
		const { user } = setup({ challenge: composed([], 45) });
		await user.click(limit());
		await user.click(limit());
		expect(box()).toHaveValue("30");
	});

	it("refuses ticked days left empty, on the line", async () => {
		const { user, props } = setup();
		await user.click(limit());
		await user.clear(box());
		await user.click(basicsSave());
		expect(box()).toHaveAttribute("aria-invalid", "true");
		expect(box()).toHaveAccessibleDescription("Enter the days, 1 to 365");
		expect(box()).toHaveFocus();
		expect(props.onSetFirstDays).not.toHaveBeenCalled();
	});

	it("asks for 1 to 365 days", async () => {
		const { user, props } = setup();
		await user.click(limit());
		await user.clear(box());
		await user.type(box(), "400");
		await user.click(basicsSave());
		expect(box()).toHaveAttribute("aria-invalid", "true");
		expect(screen.getByText("Enter the days, 1 to 365")).toBeInTheDocument();
		expect(props.onSetFirstDays).not.toHaveBeenCalled();
	});

	it("leaves an unchanged window unwritten", async () => {
		const { user, props } = setup({ challenge: composed([], 30) });
		const title = screen.getByRole("textbox", { name: "Title" });
		await user.type(title, " II");
		await user.click(basicsSave());
		expect(props.onRetitle).toHaveBeenCalled();
		expect(props.onSetFirstDays).not.toHaveBeenCalled();
	});

	it("draws a refused window beside the save", async () => {
		const { user } = setup({
			onSetFirstDays: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_challenge" as const,
			})),
		});
		await user.click(limit());
		await user.click(basicsSave());
		expect(
			await screen.findByText("That challenge is gone. Go back to Challenges."),
		).toBeInTheDocument();
	});
});

describe("ChallengeComposer, a challenge that has begun", () => {
	const LOCKED = "The challenge has started, so its start date stays as it is.";
	const RESCORE = "Changes here rescore every day so far.";
	const basicsSave = () =>
		within(screen.getByRole("region", { name: "Basics" })).getByRole("button", {
			name: "Save",
		});

	const dates = () =>
		screen.getByRole("button", {
			name: /^How long does this challenge run\?/,
		});

	it.each([
		["on its first day", "2026-04-01"],
		["while it runs", "2026-04-09"],
		["once it has ended", "2026-04-20"],
	])(
		"fixes the start with a line saying why %s, and leaves the end editable",
		async (_, today) => {
			const { user } = setup({ today });
			expect(dates()).toHaveAccessibleName(
				"How long does this challenge run? 1 Apr – 15 Apr 2026",
			);
			expect(dates()).toHaveAccessibleDescription(LOCKED);
			await user.click(dates());
			expect(dayButton("2026-04-01")).toBeEnabled();
			expect(dayButton("2026-04-20")).toBeEnabled();
			await user.click(
				screen.getByRole("button", { name: "Go to the Previous Month" }),
			);
			expect(dayButton("2026-03-31")).toBeDisabled();
		},
	);

	it("leaves both dates editable, and says nothing of it, on a challenge not yet begun", async () => {
		const { user } = setup({ today: "2026-03-31" });
		expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
		await user.click(dates());
		await pressDay(user, "2026-03-20");
		expect(dayButton("2026-03-20")).toBeEnabled();
	});

	it("moves both dates on a challenge not yet begun, whichever day is pressed first", async () => {
		const { user, props } = setup({ today: "2026-03-31" });
		await user.click(dates());
		expect(
			screen.getByRole("dialog", {
				name: "How long does this challenge run?",
			}),
		).toBeInTheDocument();
		await pickRange(user, "2026-04-10", "2026-04-03");
		expect(
			screen.queryByRole("dialog", {
				name: "How long does this challenge run?",
			}),
		).toBeNull();
		expect(dates()).toHaveAccessibleName(
			"How long does this challenge run? 3 Apr – 10 Apr 2026",
		);
		expect(dates()).toHaveFocus();
		await user.click(basicsSave());
		expect(props.onMoveWindow).toHaveBeenCalledWith({
			startDate: "2026-04-03",
			endDate: "2026-04-10",
		});
	});

	it("keeps the dates as they were when the calendar closes on one press", async () => {
		const { user } = setup({ today: "2026-03-31" });
		await user.click(dates());
		await pressDay(user, "2026-04-10");
		expect(
			screen.getByText("From 10 Apr 2026. Pick the last day"),
		).toBeInTheDocument();
		await user.keyboard("{Escape}");
		expect(dates()).toHaveAccessibleName(
			"How long does this challenge run? 1 Apr – 15 Apr 2026",
		);
		await user.click(dates());
		expect(
			within(
				screen.getByRole("dialog", {
					name: "How long does this challenge run?",
				}),
			).getByText("1 Apr – 15 Apr 2026"),
		).toBeInTheDocument();
	});

	it("saves a new end on a running challenge with its start as stored", async () => {
		const { user, props } = setup({ today: "2026-04-09" });
		await user.click(dates());
		// one press is the end: the start is not the user's to move
		await pressDay(user, "2026-04-20");
		expect(dates()).toHaveAccessibleName(
			"How long does this challenge run? 1 Apr – 20 Apr 2026",
		);
		expect(dates()).toHaveAttribute("aria-expanded", "false");
		await user.click(basicsSave());
		expect(props.onMoveWindow).toHaveBeenCalledWith({
			startDate: "2026-04-01",
			endDate: "2026-04-20",
		});
	});

	it("draws an end refused as past on the dates, not beside the save", async () => {
		const { user } = setup({
			today: "2026-04-09",
			onMoveWindow: vi.fn(async () => ({
				ok: false as const,
				reason: "end_in_past" as const,
			})),
		});
		await user.click(dates());
		await pressDay(user, "2026-04-05");
		await user.click(basicsSave());
		const refusal =
			"A challenge that has started can’t end before today. Pick today or later.";
		await screen.findByText(refusal);
		expect(dates()).toHaveAccessibleDescription(`${refusal} ${LOCKED}`);
		expect(dates()).toHaveAttribute("aria-invalid", "true");
		expect(dates()).toHaveFocus();
		expect(screen.getAllByText(refusal)).toHaveLength(1);
	});

	it("draws a start refused as locked on the dates, for a page loaded before it began", async () => {
		const { user } = setup({
			today: "2026-03-31",
			onMoveWindow: vi.fn(async () => ({
				ok: false as const,
				reason: "start_locked" as const,
			})),
		});
		await user.click(dates());
		await pickRange(user, "2026-04-03", "2026-04-15");
		await user.click(basicsSave());
		const refusal =
			"This challenge has started, so its start date stays as it is.";
		await screen.findByText(refusal);
		expect(dates()).toHaveAccessibleDescription(refusal);
	});

	it.each([
		["a running", "2026-04-09"],
		["an ended", "2026-04-20"],
	])(
		"says once, over the rows, that a dial edit on %s challenge rescores the days so far",
		(_, today) => {
			setup({
				today,
				challenge: {
					...kash,
					startDate: "2026-04-01",
					endDate: "2026-04-15",
					groups: [],
					rows: [approachRow, { ...postRow, groupId: null }],
				},
			});
			const rows = screen.getByRole("region", {
				name: "Activities and points",
			});
			expect(within(rows).getAllByText(RESCORE)).toHaveLength(1);
			for (const dial of within(rows).getAllByRole("textbox", {
				name: /^Points each/,
			}))
				expect(dial).toHaveAccessibleDescription(RESCORE);
		},
	);

	it("says nothing of rescoring on an upcoming challenge", () => {
		setup({
			today: "2026-03-31",
			challenge: { ...kash, groups: [], rows: [approachRow] },
		});
		expect(screen.queryByText(RESCORE)).not.toBeInTheDocument();
		expect(
			screen.getByRole("textbox", { name: /^Points each/ }),
		).not.toHaveAccessibleDescription();
	});
});

const doctorsRow: ChallengeRowDetail = {
	...approachRow,
	id: "row-4",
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
};

/** a row of pills: radix draws a single toggle group as a radio group */
const groupIn = (scope: HTMLElement, name: string) =>
	within(scope).getByRole("radiogroup", { name });

const pickIn = async (
	user: ReturnType<typeof userEvent.setup>,
	scope: HTMLElement,
	group: string,
	choice: string,
) =>
	user.click(
		within(groupIn(scope, group)).getByRole("radio", { name: choice }),
	);

const pickBase = async (
	user: ReturnType<typeof userEvent.setup>,
	dialog: HTMLElement,
	base: string,
) => pickIn(user, dialog, "What the row pays for", base);

describe("ChallengeComposer, which clients a row pays for", () => {
	it("draws the client conditions on a presented, closed or submitted row alone", async () => {
		const { user } = setup();
		const dialog = await openAdd(user);
		for (const base of ["Approached", "Issued", "Post"]) {
			await pickBase(user, dialog, base);
			expect(
				within(dialog).queryByRole("radiogroup", {
					name: "Occupation of the client",
				}),
			).toBeNull();
			expect(
				within(dialog).queryByRole("group", { name: "Only clients who" }),
			).toBeNull();
		}
		for (const base of ["Presented", "Closed", "Submitted"]) {
			await pickBase(user, dialog, base);
			expect(groupIn(dialog, "Occupation of the client")).toBeInTheDocument();
			expect(
				within(dialog).getByRole("group", { name: "Only clients who" }),
			).toHaveAccessibleDescription(
				"read from what the unit logged before the challenge starts",
			);
		}
	});

	it("sends the four conditions, the two quiet spans as 30 and 60 days", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Submitted");
		await pickIn(user, dialog, "Occupation of the client", "Doctor");
		await pickIn(user, dialog, "Got as far as", "Presented");
		await pickIn(user, dialog, "But never", "Closed");
		await pickIn(user, dialog, "And it has been", "Over two months");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"30",
		);
		expect(
			within(dialog).getByText("presented, never closed"),
		).toBeInTheDocument();
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenLastCalledWith(
			expect.objectContaining({
				base: { funnelStep: "submitted" },
				client: {
					occupationId: "doctor",
					reachedStep: "presented",
					neverStep: "closed",
					idleDays: 60,
				},
			}),
		);
	});

	it("sends over a month as 30 days and leaves the rest null", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Closed");
		await pickIn(user, dialog, "And it has been", "Over a month");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"5",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenLastCalledWith(
			expect.objectContaining({
				client: {
					occupationId: null,
					reachedStep: null,
					neverStep: null,
					idleDays: 30,
				},
			}),
		);
	});

	it("sends no client for a client step left on any, or a base picked away from one", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Presented");
		await pickIn(user, dialog, "Occupation of the client", "Nurse");
		await pickBase(user, dialog, "Approached");
		await pickBase(user, dialog, "Presented");
		expect(
			within(groupIn(dialog, "Occupation of the client")).getByRole("radio", {
				name: "Any occupation",
			}),
		).toHaveAttribute("aria-checked", "true");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"5",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenLastCalledWith(
			expect.objectContaining({ client: null }),
		);
	});

	it("refuses a never step at or before the step got as far as, on its own field", async () => {
		const { user, props } = setup();
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Submitted");
		await pickIn(user, dialog, "Got as far as", "Closed");
		await pickIn(user, dialog, "But never", "Closed");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"30",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));

		expect(props.onAddRow).not.toHaveBeenCalled();
		const never = groupIn(dialog, "But never");
		expect(never).toHaveAccessibleDescription(
			"Pick a step past the one they got as far as",
		);
		expect(within(never).getByRole("radio", { name: "Closed" })).toHaveFocus();

		await user.click(within(never).getByRole("radio", { name: "Submitted" }));
		expect(never).not.toHaveAccessibleDescription(
			"Pick a step past the one they got as far as",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(props.onAddRow).toHaveBeenLastCalledWith(
			expect.objectContaining({
				client: expect.objectContaining({
					reachedStep: "closed",
					neverStep: "submitted",
				}),
			}),
		);
	});

	it("draws an occupation off the list beside the occupations", async () => {
		const { user } = setup({
			onAddRow: vi.fn(async () => ({
				ok: false as const,
				reason: "unknown_occupation" as const,
			})),
		});
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Presented");
		await pickIn(user, dialog, "Occupation of the client", "Doctor");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"5",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			groupIn(dialog, "Occupation of the client"),
		).toHaveAccessibleDescription(
			"That occupation is off the unit’s list now. Reload the page and pick again.",
		);
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("draws conditions refused on their base beside the conditions", async () => {
		const { user } = setup({
			onAddRow: vi.fn(async () => ({
				ok: false as const,
				reason: "client_not_on_client_step" as const,
			})),
		});
		const dialog = await openAdd(user);
		await pickBase(user, dialog, "Closed");
		await pickIn(user, dialog, "Got as far as", "Presented");
		await user.type(
			within(dialog).getByRole("textbox", { name: "Points each" }),
			"5",
		);
		await user.click(within(dialog).getByRole("button", { name: "Add row" }));
		expect(
			within(dialog).getByRole("group", { name: "Only clients who" }),
		).toHaveAccessibleDescription(
			expect.stringContaining(
				"Only a Presented, Closed or Submitted row can pick its clients.",
			),
		);
	});

	it("names a row's clients in its chips", () => {
		setup({ challenge: composed([doctorsRow]) });
		const row = screen.getByText("Submitted").closest("li");
		if (row === null) throw new Error("no row");
		expect(
			within(row)
				.getAllByRole("listitem")
				.map((chip) => chip.textContent),
		).toEqual(["Doctor", "presented, never closed", "quiet 60+ days"]);
	});

	it("edits a row's clients, sending them every time and null once all are any", async () => {
		const { user, props } = setup({ challenge: composed([doctorsRow]) });
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Submitted" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Submitted" });
		for (const [group, choice] of [
			["Occupation of the client", "Doctor"],
			["Got as far as", "Presented"],
			["But never", "Closed"],
			["And it has been", "Over two months"],
		] as const)
			expect(
				within(groupIn(dialog, group)).getByRole("radio", { name: choice }),
			).toHaveAttribute("aria-checked", "true");

		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onEditRow).toHaveBeenLastCalledWith(
			"row-4",
			expect.objectContaining({ client: doctorsRow.client }),
		);
	});

	it("clears a row's clients as a null", async () => {
		const { user, props } = setup({ challenge: composed([doctorsRow]) });
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Submitted" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Submitted" });
		await pickIn(user, dialog, "Occupation of the client", "Any occupation");
		await pickIn(user, dialog, "Got as far as", "Any step");
		await pickIn(user, dialog, "But never", "Doesn’t matter");
		await pickIn(user, dialog, "And it has been", "Any time");
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onEditRow).toHaveBeenLastCalledWith(
			"row-4",
			expect.objectContaining({ client: null }),
		);
	});

	it("sends a row on no client step a null client from its details", async () => {
		const { user, props } = setup({ challenge: composed([issuedRow]) });
		await user.click(
			screen.getByRole("button", { name: "Edit the details of Issued" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Details of Issued" });
		expect(
			within(dialog).queryByRole("group", { name: "Only clients who" }),
		).toBeNull();
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(props.onEditRow).toHaveBeenLastCalledWith(
			"row-3",
			expect.objectContaining({ client: null }),
		);
	});
});
