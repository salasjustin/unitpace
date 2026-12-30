// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type { HelperChoice } from "@/team/helper-choices";
import {
	type LogActivityEntry,
	LogActivitySheet,
	type LogOutcome,
} from "./log-activity-sheet";

const TODAY = "2026-09-16";

/** the unit's own seats as `helperChoices` orders them: one alphabet, the um among it */
const HELPERS: HelperChoice[] = [
	{ agentCode: "70100100", name: "Josefa Ramos" },
	{ agentCode: "70106412", name: "Karina Villamor" },
	{ agentCode: "70106921", name: "Mia Tan" },
	{ agentCode: "70106114", name: "Teresita Fajardo" },
];

/** the unit's list as the catalogue composes it: *Post* asks twice, *Client servicing* not at all */
const LOGGABLE: CatalogueCategory[] = [
	{
		id: "advertisement",
		name: "Advertisement",
		activities: [
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: "where",
						variants: [
							{ id: "fb-wall", name: "FB wall", defaultPoints: null },
							{ id: "fb-story", name: "FB story", defaultPoints: null },
							{ id: "myday", name: "MyDay", defaultPoints: null },
							{ id: "instagram", name: "Instagram", defaultPoints: null },
							{
								id: "hiring-groups",
								name: "hiring groups",
								defaultPoints: null,
							},
						],
					},
					{
						axis: "what for",
						variants: [
							{ id: "branding", name: "Branding", defaultPoints: null },
							{ id: "hiring", name: "Hiring", defaultPoints: null },
							{ id: "gratitude", name: "Gratitude", defaultPoints: null },
						],
					},
				],
			},
			{
				id: "booth",
				name: "Booth",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: null,
						variants: [
							{ id: "table-top", name: "table top", defaultPoints: null },
							{ id: "finsem", name: "Finsem", defaultPoints: null },
						],
					},
				],
			},
		],
	},
	{
		id: "productivity",
		name: "Productivity",
		activities: [
			{
				id: "client-servicing",
				name: "Client servicing",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [],
			},
			{
				id: "practice-meeting",
				name: "Practice meeting",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: null,
						variants: [
							{
								id: "practice-meeting-with-the-um",
								name: "with the UM",
								defaultPoints: null,
							},
							{
								id: "practice-meeting-with-a-senior-agent",
								name: "with a senior agent",
								defaultPoints: null,
							},
						],
					},
				],
			},
		],
	},
	{
		id: "isolated",
		name: "Isolated",
		activities: [
			{
				id: "prospect-list",
				name: "Prospect list",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: null,
						variants: [
							{ id: "clients", name: "clients", defaultPoints: null },
							{ id: "recruits", name: "recruits", defaultPoints: null },
						],
					},
				],
			},
		],
	},
];

/** the press the sheet turns down itself, as `UNANSWERED` words it */
const HELD = "Answer every question before you save.";
const CLOSED =
	"That month is closed. Log days in this month, and last month's up to the 5th.";

const trigger = () => screen.getByRole("button", { name: "Log activity" });
const day = () => screen.getByLabelText("Day");
const save = (name: string) => screen.getByRole("button", { name });
/** the clipped region ScrollFade draws; the press below it is what has to stay reachable */
const scrolls = () => document.querySelector(".edge-fade");

/** mounts Home's press and opens the sheet from it, as the agent does */
async function openSheet(
	onLog: (entry: LogActivityEntry) => Promise<LogOutcome> = vi.fn(
		async () => ({ ok: true }) as LogOutcome,
	),
	loggable: CatalogueCategory[] = LOGGABLE,
	helpers: HelperChoice[] = HELPERS,
) {
	const user = userEvent.setup();
	render(
		<LogActivitySheet
			helpers={helpers}
			loggable={loggable}
			onLog={onLog}
			today={TODAY}
		/>,
	);
	await user.click(trigger());
	return { user, onLog };
}

describe("LogActivitySheet", () => {
	it("lists the agent's own activities under the category that holds them", async () => {
		await openSheet();
		const sheet = within(screen.getByRole("dialog", { name: "Log activity" }));
		expect(
			sheet.getAllByRole("heading").map((head) => head.textContent),
		).toEqual(["Log activity", "Advertisement", "Productivity", "Isolated"]);
		// exactly what it was handed, and a Close: an invented row fails here
		expect(sheet.getAllByRole("button").map((row) => row.textContent)).toEqual([
			"Close",
			"PostFB wall, FB story, MyDay, Instagram, hiring groups",
			"Boothtable top, Finsem",
			"Client servicing",
			"Practice meetingwith the UM, with a senior agent",
			"Prospect listclients, recruits",
		]);
	});

	it("takes a category and an activity the unit adds later", async () => {
		await openSheet(undefined, [
			...LOGGABLE,
			{
				id: "referrals",
				name: "Referrals",
				activities: [
					{
						id: "asked-for-names",
						name: "Asked for names",
						recordedBy: "agent",
						defaultPoints: null,
						axes: [],
					},
				],
			},
		]);
		expect(
			screen.getByRole("heading", { name: "Referrals" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Asked for names" }),
		).toBeInTheDocument();
	});

	it("asks Post where and what for, and writes one activity carrying both", async () => {
		const onLog = vi.fn(async () => ({ ok: true }) as LogOutcome);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Post" }));
		expect(
			screen.getByRole("radiogroup", { name: "Where" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("radiogroup", { name: "What for" }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("radio", { name: "FB story" }));
		await user.click(screen.getByRole("radio", { name: "Branding" }));
		await user.click(save("Save Post"));

		expect(onLog).toHaveBeenCalledWith({
			date: TODAY,
			activityTypeId: "post",
			variantIds: ["fb-story", "branding"],
		});
	});

	it("holds the press until every question Post asks has an answer", async () => {
		const onLog = vi.fn(async () => ({ ok: true }) as LogOutcome);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Post" }));
		await user.click(screen.getByRole("radio", { name: "FB story" }));

		const press = save("Save Post");
		expect(press).toHaveAttribute("aria-disabled", "true");
		await user.click(press);
		expect(onLog).not.toHaveBeenCalled();

		// a press that says nothing reads as a dead button: it words why, and lands in the
		// question it is waiting on rather than leaving the blocker off screen
		expect(screen.getByRole("radio", { name: "Branding" })).toHaveFocus();
		expect(
			screen.getByRole("radiogroup", { name: "What for" }),
		).toHaveAccessibleDescription(HELD);

		// and it is drawn in that question's own group, not in the slot beside the date box
		expect(
			screen.getByRole("radiogroup", { name: "What for" }).parentElement,
		).toContainElement(screen.getByText(HELD).closest("[role=alert]"));
		expect(day()).not.toHaveAccessibleDescription();
		expect(day()).not.toHaveAttribute("aria-invalid");

		// the correction pass: answering it takes the reason back off
		await user.click(screen.getByRole("radio", { name: "Gratitude" }));
		for (const region of screen.getAllByRole("alert"))
			expect(region).toBeEmptyDOMElement();
	});

	it("keeps the refusal region mounted, unhidden, and holding its box before anything refuses", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Client servicing" }));

		// jsdom draws no css, so what it can prove is that the region carries nothing to hide it,
		// and one class that reserves the box rather than hiding anything: on a short sheet the
		// footer shrinks for nothing, so a box claimed on arrival is a box the questions lose
		const refusal = screen.getByRole("alert");
		expect(refusal).toBeEmptyDOMElement();
		expect(refusal.className).toBe("short:min-h-11");
	});

	it("offers the open month and no day past today", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Client servicing" }));
		expect(day()).toHaveAttribute("min", "2026-09-01");
		expect(day()).toHaveAttribute("max", TODAY);
	});

	it("refuses a day outside the open month at the control that picked it", async () => {
		const onLog = vi.fn(
			async () => ({ ok: false, problem: "closed_month" }) as LogOutcome,
		);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Client servicing" }));
		fireEvent.change(day(), { target: { value: "2026-07-14" } });
		await user.click(save("Save Client servicing"));

		const refusal = screen.getByRole("alert");
		expect(refusal).toHaveTextContent(CLOSED);
		expect(day()).toHaveAttribute("aria-invalid", "true");
		expect(day()).toHaveAccessibleDescription(refusal.textContent ?? "");
		expect(day()).toHaveFocus();

		// the correction pass: the mark clears the moment the day moves
		fireEvent.change(day(), { target: { value: "2026-09-04" } });
		expect(day()).not.toHaveAttribute("aria-invalid");
		expect(screen.getByRole("alert")).toBeEmptyDOMElement();
	});

	it("stays open and keeps its press when the write never answers", async () => {
		const onLog = vi.fn(async () => {
			throw new Error("offline");
		});
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Client servicing" }));
		await user.click(save("Save Client servicing"));

		expect(screen.getByRole("alert")).toHaveTextContent(
			"That didn't save. Try again.",
		);
		// nothing about the day, so the press keeps the refusal and the focus
		expect(day()).not.toHaveAttribute("aria-invalid");
		expect(save("Save Client servicing")).toHaveAccessibleDescription(
			"That didn't save. Try again.",
		);
	});

	it("takes a chosen prospect list and offers no off state", async () => {
		const onLog = vi.fn(async () => ({ ok: true }) as LogOutcome);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Prospect list" }));

		const lists = screen.getAllByRole("radio");
		expect(lists.map((list) => list.textContent)).toEqual([
			"clients",
			"recruits",
		]);
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(screen.queryByRole("switch")).toBeNull();
		// not done is the absence of a row, so the press has nothing to send until a list is picked
		expect(save("Save Prospect list")).toHaveAttribute("aria-disabled", "true");

		await user.click(screen.getByRole("radio", { name: "clients" }));
		await user.click(save("Save Prospect list"));
		expect(onLog).toHaveBeenCalledWith({
			date: TODAY,
			activityTypeId: "prospect-list",
			variantIds: ["clients"],
		});
	});

	it("writes an activity that asks nothing on the day alone", async () => {
		const onLog = vi.fn(async () => ({ ok: true }) as LogOutcome);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Client servicing" }));
		expect(screen.queryByRole("radio")).toBeNull();
		await user.click(save("Save Client servicing"));
		expect(onLog).toHaveBeenCalledWith({
			date: TODAY,
			activityTypeId: "client-servicing",
			variantIds: [],
		});
	});

	it("asks for no photo, no link and no proof of any kind", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Post" }));
		const sheet = screen.getByRole("dialog");
		expect(sheet.querySelector("input[type=file]")).toBeNull();
		// the day is the only box; a date input carries no role, so nothing typed into is offered
		expect(within(sheet).queryAllByRole("textbox")).toEqual([]);
		expect(
			within(sheet).queryByText(/photo|link|proof|approv|pending/i),
		).toBeNull();
	});

	it("keeps the press below the scrolling questions, not inside them", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Post" }));
		const region = scrolls();
		expect(region).toHaveClass("overflow-y-auto");
		expect(
			region?.contains(screen.getByRole("radio", { name: "FB wall" })),
		).toBe(true);
		expect(region?.contains(save("Save Post"))).toBe(false);
		expect(screen.getByRole("dialog")).toHaveClass("max-h-(--dialog-max-h)");
	});

	it("caps its width rather than stretching to a desktop window", async () => {
		await openSheet();
		// side=bottom is inset-x-0: uncapped, the rows and the press run the window's whole
		// width and Day sits a screen from its own box. jsdom lays out nothing, so the class
		// is what it can prove
		expect(screen.getByRole("dialog")).toHaveClass(
			"mx-auto",
			"max-w-(--dialog-w)",
		);
	});

	it("keeps the write's own refusal in the day's slot with questions on screen", async () => {
		const onLog = vi.fn(
			async () => ({ ok: false, problem: "closed_month" }) as LogOutcome,
		);
		const { user } = await openSheet(onLog);
		await user.click(screen.getByRole("button", { name: "Post" }));
		await user.click(screen.getByRole("radio", { name: "FB story" }));
		await user.click(screen.getByRole("radio", { name: "Branding" }));
		await user.click(save("Save Post"));

		expect(day()).toHaveAttribute("aria-invalid", "true");
		expect(day()).toHaveAccessibleDescription(CLOSED);
		// the questions describe nothing: the day is what the write turned down
		for (const group of screen.getAllByRole("radiogroup"))
			expect(group).not.toHaveAccessibleDescription();
	});

	it("hands focus back to Home's press when the sheet is escaped", async () => {
		const { user } = await openSheet();
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(trigger()).toHaveFocus();
	});

	it("opens back at the list, never on the activity last picked", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Post" }));
		await user.keyboard("{Escape}");
		await user.click(trigger());
		expect(screen.getByRole("dialog", { name: "Log activity" })).toBeVisible();
	});

	describe("a practice meeting", () => {
		/** the pane the tag is asked on, reached the way the agent reaches it: the senior-agent choice */
		const openPane = async (
			onLog = vi.fn(async () => ({ ok: true }) as LogOutcome),
			helpers = HELPERS,
		) => {
			const { user } = await openSheet(onLog, LOGGABLE, helpers);
			await user.click(
				screen.getByRole("button", { name: "Practice meeting" }),
			);
			await user.click(
				screen.getByRole("radio", { name: "with a senior agent" }),
			);
			return { user, onLog };
		};
		const whoHelped = () =>
			screen.queryByRole("radiogroup", { name: "Who helped" });
		const seats = () =>
			within(whoHelped() as HTMLElement)
				.getAllByRole("radio")
				.map((seat) => seat.textContent);
		const search = () =>
			screen.getByRole("searchbox", { name: "Find an agent" });

		it("hides who helped until the senior-agent choice is picked", async () => {
			const { user } = await openSheet(undefined, LOGGABLE, HELPERS);
			await user.click(
				screen.getByRole("button", { name: "Practice meeting" }),
			);
			expect(whoHelped()).toBeNull();

			await user.click(screen.getByRole("radio", { name: "with the UM" }));
			expect(whoHelped()).toBeNull();
			expect(scrolls()).not.toHaveClass("short:grid");

			await user.click(
				screen.getByRole("radio", { name: "with a senior agent" }),
			);
			expect(whoHelped()).not.toBeNull();
			expect(scrolls()).toHaveClass("short:grid");
		});

		it("clears the tag when the choice moves off the senior agent", async () => {
			const { user, onLog } = await openPane();
			await user.click(screen.getByRole("radio", { name: "Mia Tan" }));
			await user.click(screen.getByRole("radio", { name: "with the UM" }));
			expect(whoHelped()).toBeNull();

			await user.click(save("Save Practice meeting"));
			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-the-um"],
			});
		});

		it("leads with the untagged meeting, then the unit's seats, name alone", async () => {
			await openPane();
			expect(whoHelped()).not.toBeNull();
			expect(seats()).toEqual([
				"Nobody",
				"Josefa Ramos",
				"Karina Villamor",
				"Mia Tan",
				"Teresita Fajardo",
			]);
			// nothing tagged is the answer it opens on, and it says so rather than reading as unanswered
			expect(screen.getByRole("radio", { name: "Nobody" })).toBeChecked();
		});

		it("narrows the list to what the search matches", async () => {
			const { user } = await openPane();
			await user.type(search(), "tan");
			expect(seats()).toEqual(["Nobody", "Mia Tan"]);
			expect(screen.queryByRole("radio", { name: "Josefa Ramos" })).toBeNull();

			await user.clear(search());
			expect(seats()).toHaveLength(5);
		});

		it("says so when the search finds nobody", async () => {
			const { user } = await openPane();
			// the region is drawn and empty first, so the sentence lands in one already read
			const said = screen.getByRole("status");
			expect(said).toBeEmptyDOMElement();
			expect(said.className).toBe("");

			await user.type(search(), "zzz");
			expect(seats()).toEqual(["Nobody"]);
			expect(said).toHaveTextContent("No one matches that search.");
		});

		it("sends the tagged agent's code, never their name", async () => {
			const { user, onLog } = await openPane();
			await user.type(search(), "jos");
			await user.click(screen.getByRole("radio", { name: "Josefa Ramos" }));
			await user.click(save("Save Practice meeting"));

			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
				helpedBy: "70100100",
			});
		});

		it("keeps the tagged seat listed when the search would drop it", async () => {
			const { user, onLog } = await openPane();
			await user.click(screen.getByRole("radio", { name: "Mia Tan" }));
			await user.type(search(), "zzz");

			// a tag the list stopped showing would be one the save sends unseen
			expect(seats()).toEqual(["Nobody", "Mia Tan"]);
			expect(screen.getByRole("radio", { name: "Mia Tan" })).toBeChecked();
			await user.click(save("Save Practice meeting"));
			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
				helpedBy: "70106921",
			});
		});

		it("writes the meeting nobody was tagged on", async () => {
			const { user, onLog } = await openPane();
			await user.click(save("Save Practice meeting"));

			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
			});
		});

		it("takes the tag back off when Nobody is chosen", async () => {
			const { user, onLog } = await openPane();
			const tagged = screen.getByRole("radio", { name: "Karina Villamor" });
			await user.click(tagged);
			expect(tagged).toBeChecked();

			await user.click(screen.getByRole("radio", { name: "Nobody" }));
			expect(tagged).not.toBeChecked();
			await user.click(save("Save Practice meeting"));
			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
			});
		});

		it("holds the tag where it is when the chosen row is pressed again", async () => {
			const { user } = await openPane();
			const tagged = screen.getByRole("radio", { name: "Mia Tan" });
			await user.click(tagged);
			await user.click(tagged);
			// the axes refuse radix's clear too: the answer is always one of the rows
			expect(tagged).toBeChecked();
		});

		it("sends nothing on Enter in the search: the filter has nothing to submit", async () => {
			const { user, onLog } = await openPane();
			await user.type(search(), "mia{Enter}");
			expect(onLog).not.toHaveBeenCalled();
		});

		it("asks nobody on a unit holding no other seat", async () => {
			const { user, onLog } = await openPane(undefined, []);
			expect(whoHelped()).toBeNull();
			expect(screen.queryByRole("searchbox")).toBeNull();

			await user.click(save("Save Practice meeting"));
			expect(onLog).toHaveBeenCalledWith({
				date: TODAY,
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
			});
		});

		it("drops the picker's own scroller where the sheet has no room for it", async () => {
			await openPane();
			const list = whoHelped()?.parentElement as HTMLElement;

			// a second scroller inside a short sheet's body strands the picker below the fold and
			// swallows the drag that would reach it. jsdom computes no layout, so the class is
			// what it can prove
			expect(list).toHaveClass("overflow-y-auto", "flex-1", "short:flex-none");
			expect(list.parentElement).toHaveClass("flex-1", "short:flex-none");
			// the two-row floor stays: it is what holds the zero-results state open
			expect(list).toHaveClass("min-h-24");
		});

		it("opens the picker beside the question a short sheet has no room to stack it under", async () => {
			await openPane();
			const picker = whoHelped()?.parentElement?.parentElement as HTMLElement;
			const body = scrolls() as HTMLElement;

			// the acceptance is geometric — the search box and a first row visible at rest in a
			// 300px sheet — and jsdom lays out nothing, so what it proves is the column contract
			// the geometry rests on: two tracks, the picker pinned to the second one's top
			expect(body).toContainElement(picker);
			expect(body).toHaveClass("short:grid", "short:grid-cols-2");
			expect(picker).toHaveClass("short:col-start-2", "short:row-start-1");
		});

		it("drops the picker's drawn label where the sheet has no room for it, keeping its name", async () => {
			await openPane();
			const label = screen.getByText("Who helped");

			// the label and the gap under it are 28px of a 165px scrollport: with them the first
			// named row was clipped and every pixel of it sat inside the edge fade
			expect(label).toHaveClass("short:sr-only");
			expect(whoHelped()).toHaveAttribute("aria-labelledby", label.id);
			expect(whoHelped()).toHaveAccessibleName("Who helped");
		});

		it("draws the day's refusal in a box the footer already held, not one the picker gives up", async () => {
			const onLog = vi.fn(
				async () => ({ ok: false, problem: "closed_month" }) as LogOutcome,
			);
			const { user } = await openPane(onLog);
			const slot = within(
				day().closest("[role=group]")?.parentElement as HTMLElement,
			).getByRole("alert");
			const reserved = slot.className;

			await user.click(save("Save Practice meeting"));
			// the footer is shrink-0, so two lines arriving here took 38px off the scrollport and
			// left no helper row on screen. the same box, refused or not, is what jsdom can prove
			expect(slot).toHaveTextContent(CLOSED);
			expect(slot.className).toBe(reserved);
		});

		it("says nothing about what the tag is worth", async () => {
			await openPane();
			expect(
				within(screen.getByRole("dialog")).queryByText(
					/point|pts|credit|worth|earn/i,
				),
			).toBeNull();
		});
	});

	it("sits the day beside the press on a short sheet, and stacks the pair on a tall one", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Practice meeting" }));
		const footer = save("Save Practice meeting").parentElement as HTMLElement;

		// the footer shrinks for nothing, so stacked it spends 156px of a 300px sheet on chrome:
		// on a short one the pair takes a row, and the day keeps the refusal slot it marks
		expect(footer).toHaveClass("shrink-0", "short:flex-row");
		expect(footer).toContainElement(day());
		const withTheDay = day().closest("[role=group]")?.parentElement;
		expect(
			within(withTheDay as HTMLElement).getByRole("alert"),
		).toBeEmptyDOMElement();
	});

	it("lays no column across a pane that holds one block", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Post" }));
		// two questions and nothing else: the width buys a stacked pane nothing
		expect(scrolls()).not.toHaveClass("short:grid");
	});

	it("asks who helped on a practice meeting and on nothing else", async () => {
		const { user } = await openSheet();
		await user.click(screen.getByRole("button", { name: "Post" }));
		expect(screen.queryByRole("radiogroup", { name: "Who helped" })).toBeNull();
		expect(screen.queryByRole("radio", { name: "Josefa Ramos" })).toBeNull();
	});
});
