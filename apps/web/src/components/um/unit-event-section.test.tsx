// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type {
	UnitEventGroup,
	UnitEventRemoveResult,
	UnitEventResult,
} from "@/activity/unit-event.server";
import type { HelperChoice } from "@/team/helper-choices";
import {
	UnitEventSection,
	type UnitEventSectionProps,
} from "./unit-event-section";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const TODAY = "2026-09-16";

/** the whole unit in force today, as `readUnitAttendees` orders it: one alphabet, the um in it */
const ATTENDEES: HelperChoice[] = [
	{ agentCode: "70100100", name: "Josefa Ramos" },
	{ agentCode: "70106412", name: "Karina Villamor" },
	{ agentCode: "70106921", name: "Mia Tan" },
	{ agentCode: "70106114", name: "Teresita Fajardo" },
];

/**
 * what the catalogue says the unit records. *Attend* is the one carrying a named axis, and so the
 * one whose last variant is the attendee's own rather than the room's
 */
const UNIT_ACTIVITIES: CatalogueCategory[] = [
	{
		id: "productivity",
		name: "Productivity",
		activities: [
			{
				id: "attend",
				name: "Attend",
				recordedBy: "unit",
				defaultPoints: null,
				axes: [
					{
						axis: null,
						variants: [
							{
								id: "attend-unit-or-branch-meeting",
								name: "unit or branch meeting",
								defaultPoints: null,
							},
							{
								id: "attend-kash-session",
								name: "KASH session",
								defaultPoints: null,
							},
						],
					},
					{
						axis: "what else",
						variants: [
							{
								id: "attend-shared-learnings",
								name: "shared my learnings",
								defaultPoints: null,
							},
						],
					},
				],
			},
			{
				id: "unit-gc",
				name: "Unit GC",
				recordedBy: "unit",
				defaultPoints: null,
				axes: [
					{
						axis: null,
						variants: [
							{
								id: "unit-gc-morning-huddle",
								name: "morning huddle",
								defaultPoints: null,
							},
							{
								id: "unit-gc-quote-thread",
								name: "quote thread",
								defaultPoints: null,
							},
						],
					},
				],
			},
		],
	},
];

/** one logged event: a meeting the whole unit carries, and the one attendee who shared */
const LOGGED: UnitEventGroup = {
	date: "2026-09-15",
	activityTypeId: "attend",
	activityName: "Attend",
	variantNames: ["unit or branch meeting"],
	roomVariantIds: ["attend-unit-or-branch-meeting"],
	ticks: [
		{
			activityId: "6f1b0e7c-0000-4000-8000-000000000001",
			agentCode: "70100100",
			name: "Josefa Ramos",
			variantIds: ["attend-unit-or-branch-meeting"],
		},
		{
			activityId: "6f1b0e7c-0000-4000-8000-000000000002",
			agentCode: "70106921",
			name: "Mia Tan",
			variantIds: ["attend-unit-or-branch-meeting", "attend-shared-learnings"],
		},
	],
};

const CLOSED =
	"That month is closed. Log days in this month, and last month's up to the 5th.";
/** the press the sheet turns down itself, as `NOBODY_TICKED` words it */
const NO_TICKS = "Tick who was there before you save.";

const logPress = () =>
	screen.getByRole("button", { name: "Log a unit activity" });
const activityBox = () => screen.getByRole("combobox", { name: /^Activity/ });
const save = (name = "Save") => screen.getByRole("button", { name });
const tickFor = (name: string) => screen.getByRole("checkbox", { name });
const search = () => screen.getByRole("searchbox", { name: "Find an agent" });

function mount(over: Partial<UnitEventSectionProps> = {}) {
	const props: UnitEventSectionProps = {
		activities: UNIT_ACTIVITIES,
		attendees: ATTENDEES,
		events: [],
		today: TODAY,
		onLog: vi.fn(async (): Promise<UnitEventResult> => ({
			ok: true,
			activities: [],
		})),
		onUntick: vi.fn(async (): Promise<UnitEventRemoveResult> => ({ ok: true })),
		onRemoveEvent: vi.fn(async (): Promise<UnitEventRemoveResult> => ({
			ok: true,
		})),
		...over,
	};
	const user = userEvent.setup();
	render(<UnitEventSection {...props} />);
	return { user, ...props };
}

/** opens the log sheet and answers the activity's own question, which is the room's */
async function openFor(
	activity: "Attend" | "Unit GC",
	variant: string,
	over: Partial<UnitEventSectionProps> = {},
) {
	const mounted = mount(over);
	await mounted.user.click(logPress());
	await mounted.user.click(activityBox());
	await mounted.user.click(
		await screen.findByRole("option", { name: activity }),
	);
	await mounted.user.click(screen.getByRole("radio", { name: variant }));
	return mounted;
}

describe("UnitEventSection, logging one event", () => {
	it("writes the room once: the event's variant at the top, each attendee on their own entry", async () => {
		const { user, onLog } = await openFor("Unit GC", "morning huddle");
		await user.click(tickFor("Josefa Ramos"));
		await user.click(tickFor("Mia Tan"));
		await user.click(save("Save Unit GC"));

		expect(onLog).toHaveBeenCalledTimes(1);
		expect(onLog).toHaveBeenCalledWith({
			date: TODAY,
			activityTypeId: "unit-gc",
			variantIds: ["unit-gc-morning-huddle"],
			attendees: [
				{ agentCode: "70100100", variantIds: [] },
				{ agentCode: "70106921", variantIds: [] },
			],
		});
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"Unit GC logged for 2 agents.",
		);
	});

	it("puts a named axis on the attendee it was ticked for and on nobody else", async () => {
		const { user, onLog } = await openFor("Attend", "unit or branch meeting");
		await user.click(tickFor("Josefa Ramos"));
		await user.click(tickFor("Mia Tan"));
		await user.click(tickFor("Mia Tan shared my learnings"));
		await user.click(save("Save Attend"));

		expect(onLog).toHaveBeenCalledWith(
			expect.objectContaining({
				variantIds: ["attend-unit-or-branch-meeting"],
				attendees: [
					{ agentCode: "70100100", variantIds: [] },
					{ agentCode: "70106921", variantIds: ["attend-shared-learnings"] },
				],
			}),
		);
	});

	it("offers an attendee's own tick only to a ticked row, and clears it when the tick comes off", async () => {
		const { user } = await openFor("Attend", "KASH session");
		expect(
			screen.queryByRole("checkbox", { name: /shared my learnings/ }),
		).toBeNull();

		await user.click(tickFor("Mia Tan"));
		await user.click(tickFor("Mia Tan shared my learnings"));
		expect(tickFor("Mia Tan shared my learnings")).toBeChecked();

		// a tick about someone who was not there is not a state to hold
		await user.click(tickFor("Mia Tan"));
		await user.click(tickFor("Mia Tan"));
		expect(tickFor("Mia Tan shared my learnings")).not.toBeChecked();
	});

	it("offers nothing to log where the catalogue holds none of the unit's own", () => {
		mount({ activities: [] });
		expect(
			screen.queryByRole("button", { name: "Log a unit activity" }),
		).toBeNull();
	});
});

describe("UnitEventSection, the tick list", () => {
	it("filters by name, and keeps a ticked row whatever is typed", async () => {
		const { user } = await openFor("Unit GC", "morning huddle");
		await user.click(tickFor("Mia Tan"));
		await user.type(search(), "ram");

		expect(tickFor("Josefa Ramos")).toBeVisible();
		// exempt from the filter: a row the list stops drawing is one the save still sends
		expect(tickFor("Mia Tan")).toBeChecked();
		expect(
			screen.queryByRole("checkbox", { name: "Karina Villamor" }),
		).toBeNull();
	});

	it("does not submit the form on Enter in the search box", async () => {
		const { user, onLog } = await openFor("Unit GC", "morning huddle");
		await user.click(tickFor("Mia Tan"));
		await user.type(search(), "mia{Enter}");

		expect(onLog).not.toHaveBeenCalled();
	});

	it("ticks the whole unit with a filter active, not the rows the filter left", async () => {
		const { user, onLog } = await openFor("Unit GC", "quote thread");
		await user.type(search(), "ram");
		await user.click(screen.getByRole("button", { name: "Everyone" }));
		await user.click(save("Save Unit GC"));

		expect(onLog).toHaveBeenCalledWith(
			expect.objectContaining({
				attendees: ATTENDEES.map((who) => ({
					agentCode: who.agentCode,
					variantIds: [],
				})),
			}),
		);
	});

	it("clears every tick with a filter active too", async () => {
		const { user } = await openFor("Unit GC", "quote thread");
		await user.click(screen.getByRole("button", { name: "Everyone" }));
		await user.type(search(), "ram");
		await user.click(screen.getByRole("button", { name: "Clear" }));

		expect(screen.getByText("0 of 4 ticked")).toBeVisible();
		expect(tickFor("Josefa Ramos")).not.toBeChecked();
	});

	it("counts who is ticked", async () => {
		const { user } = await openFor("Unit GC", "morning huddle");
		expect(screen.getByText("0 of 4 ticked")).toBeVisible();
		await user.click(tickFor("Mia Tan"));
		expect(screen.getByText("1 of 4 ticked")).toBeVisible();
	});
});

describe("UnitEventSection, a press the sheet turns down itself", () => {
	it("holds a save with nobody ticked at the list, and sends nothing", async () => {
		const { user, onLog } = await openFor("Unit GC", "morning huddle");
		await user.click(save("Save Unit GC"));

		expect(onLog).not.toHaveBeenCalled();
		expect(save("Save Unit GC")).toHaveAccessibleDescription(NO_TICKS);
		expect(tickFor("Josefa Ramos")).toHaveFocus();
	});

	it("holds a save with no activity picked at the picker", async () => {
		const { user, onLog } = mount();
		await user.click(logPress());
		// all three LogBody live regions stay mounted while empty before any refusal arrives
		const alerts = screen.getAllByRole("alert");
		expect(alerts).toHaveLength(3);
		for (const alert of alerts) expect(alert).toBeEmptyDOMElement();

		await user.click(save("Save"));

		expect(onLog).not.toHaveBeenCalled();
		expect(activityBox()).toHaveAccessibleDescription(
			"Pick the activity first.",
		);
		expect(activityBox()).toHaveFocus();
	});

	it("holds a save with the activity's question unanswered at that question", async () => {
		const { user, onLog } = mount();
		await user.click(logPress());
		await user.click(activityBox());
		await user.click(await screen.findByRole("option", { name: "Unit GC" }));
		await user.click(tickFor("Mia Tan"));
		await user.click(save("Save Unit GC"));

		expect(onLog).not.toHaveBeenCalled();
		expect(
			screen.getByRole("radiogroup", { name: "Which one" }),
		).toHaveAccessibleDescription("Answer every question before you save.");
	});
});

describe("UnitEventSection, a write the server turns down", () => {
	it("marks the day for a refusal the day caused, and puts the focus back on it", async () => {
		const onLog = vi.fn(
			async () => ({ ok: false, reason: "month_closed" }) as const,
		);
		const { user } = await openFor("Unit GC", "morning huddle", { onLog });
		await user.click(tickFor("Mia Tan"));
		await user.click(save("Save Unit GC"));

		const day = screen.getByLabelText("Date");
		expect(day).toHaveAccessibleDescription(CLOSED);
		expect(day).toHaveAttribute("aria-invalid", "true");
		expect(day).toHaveFocus();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("draws every other refusal beside the press that earned it", async () => {
		const onLog = vi.fn(
			async () => ({ ok: false, reason: "not_a_unit_activity" }) as const,
		);
		const { user } = await openFor("Unit GC", "morning huddle", { onLog });
		await user.click(tickFor("Mia Tan"));
		await user.click(save("Save Unit GC"));

		expect(save("Save Unit GC")).toHaveAccessibleDescription(
			"That one isn't the unit's to log. Pick another.",
		);
		expect(screen.getByLabelText("Date")).not.toHaveAttribute("aria-invalid");
	});
});

describe("UnitEventSection, an event already logged", () => {
	const openLogged = async (over: Partial<UnitEventSectionProps> = {}) => {
		const mounted = mount({ events: [LOGGED], ...over });
		await mounted.user.click(screen.getByRole("button", { name: /^Attend/ }));
		return mounted;
	};

	it("lists the event by its day, its activity and how many it landed on", () => {
		mount({ events: [LOGGED] });
		const row = screen.getByRole("button", { name: /^Attend/ });
		expect(row).toHaveTextContent("Attend");
		expect(row).toHaveTextContent("Tue, 15 Sep");
		expect(row).toHaveTextContent("2 agents");
	});

	it("names the room's own variants after the activity, and reads as one sentence", () => {
		mount({ events: [LOGGED] });
		expect(
			screen.getByRole("button", {
				name: "Attend, unit or branch meeting, Tue, 15 Sep, 2 agents",
			}),
		).toBeVisible();
	});

	it("names nothing more where the room carried no variant of its own", () => {
		mount({ events: [{ ...LOGGED, variantNames: [] }] });
		expect(
			screen.getByRole("button", { name: "Attend, Tue, 15 Sep, 2 agents" }),
		).toBeInTheDocument();
	});

	it("joins several of the room's variants with commas", () => {
		mount({
			events: [
				{ ...LOGGED, variantNames: ["unit or branch meeting", "KASH session"] },
			],
		});
		expect(
			screen.getByText("unit or branch meeting, KASH session"),
		).toBeInTheDocument();
	});

	it("draws two rooms of one activity on one day as two rows that keep their identity across a re-read", () => {
		const kash: UnitEventGroup = {
			...LOGGED,
			roomVariantIds: ["attend-kash-session"],
			variantNames: ["KASH session"],
			ticks: [LOGGED.ticks[0] as UnitEventGroup["ticks"][number]],
		};
		const props: UnitEventSectionProps = {
			activities: UNIT_ACTIVITIES,
			attendees: ATTENDEES,
			events: [LOGGED, kash],
			today: TODAY,
			onLog: vi.fn(),
			onUntick: vi.fn(),
			onRemoveEvent: vi.fn(),
		};
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		const { rerender } = render(<UnitEventSection {...props} />);
		const rows = screen.getAllByRole("button", {
			name: /^Attend, .*Tue, 15 Sep/,
		});
		expect(rows).toHaveLength(2);
		const kashRow = screen.getByRole("button", {
			name: "Attend, KASH session, Tue, 15 Sep, 1 agent",
		});

		rerender(<UnitEventSection {...props} events={[kash]} />);
		expect(
			screen.getByRole("button", {
				name: "Attend, KASH session, Tue, 15 Sep, 1 agent",
			}),
		).toBe(kashRow);
		expect(errors).not.toHaveBeenCalled();
		errors.mockRestore();
	});

	it("says so where the month holds no event of the unit's own", () => {
		mount();
		expect(screen.getByText("Nothing logged this month.")).toBeVisible();
	});

	it("names what the whole room carries once, and what one attendee carries on their row", async () => {
		await openLogged();
		const sheet = within(
			screen.getByRole("dialog", { name: "Attend, unit or branch meeting" }),
		);
		// the variant the whole room carries is named once, in the heading
		expect(sheet.getAllByText("unit or branch meeting")).toHaveLength(1);
		// and the one only Mia carries is on her row alone
		expect(sheet.getAllByText("shared my learnings")).toHaveLength(1);
		expect(
			sheet.getByRole("button", { name: "Remove Josefa Ramos" }),
		).toBeVisible();
		expect(sheet.getByRole("button", { name: "Remove Mia Tan" })).toBeVisible();
	});

	it("unticks one attendee by the row on their own day", async () => {
		const { user, onUntick } = await openLogged();
		await user.click(screen.getByRole("button", { name: "Remove Mia Tan" }));

		expect(onUntick).toHaveBeenCalledWith({
			agentCode: "70106921",
			activityId: "6f1b0e7c-0000-4000-8000-000000000002",
		});
	});

	it("takes the whole event off every day it landed on, in one press", async () => {
		const { user, onRemoveEvent } = await openLogged();
		const press = screen.getByRole("button", { name: "Remove for everyone" });
		expect(press).toHaveAttribute("data-variant", "destructive");
		expect(
			screen.getByRole("button", { name: "Remove Mia Tan" }),
		).toHaveAttribute("data-variant", "destructive");
		await user.click(press);

		expect(onRemoveEvent).toHaveBeenCalledWith([
			{
				agentCode: "70100100",
				activityId: "6f1b0e7c-0000-4000-8000-000000000001",
			},
			{
				agentCode: "70106921",
				activityId: "6f1b0e7c-0000-4000-8000-000000000002",
			},
		]);
	});

	it("reports a refused untick at the row that asked for it", async () => {
		const onUntick = vi.fn(
			async () => ({ ok: false, reason: "already_superseded" }) as const,
		);
		const { user } = await openLogged({ onUntick });
		await user.click(screen.getByRole("button", { name: "Remove Mia Tan" }));

		const gone = "That is already off their day. Close this and look again.";
		expect(
			screen.getByRole("button", { name: "Remove Mia Tan" }),
		).toHaveAccessibleDescription(gone);
		expect(
			screen.getByRole("button", { name: "Remove Josefa Ramos" }),
		).not.toHaveAccessibleDescription(gone);
	});

	it("reports a refused removal at the press that asked for it", async () => {
		const onRemoveEvent = vi.fn(
			async () => ({ ok: false, reason: "month_closed" }) as const,
		);
		const { user } = await openLogged({ onRemoveEvent });
		await user.click(
			screen.getByRole("button", { name: "Remove for everyone" }),
		);

		expect(
			screen.getByRole("button", { name: "Remove for everyone" }),
		).toHaveAccessibleDescription(CLOSED);
	});
});

const filterSlot = () =>
	screen.getByRole("button", { name: "Agent filter" }).parentElement;

describe("UnitEventSection, the agent filter", () => {
	it("draws a passed filter in the header row, just ahead of the Log press", () => {
		mount({ filter: <button type="button">Agent filter</button> });
		expect(filterSlot()?.nextElementSibling).toContainElement(logPress());
	});

	it("leaves the Log press beside the heading when none is passed", () => {
		mount();
		expect(logPress().parentElement).toContainElement(
			screen.getByRole("heading", { name: "Unit events" }),
		);
	});
});
