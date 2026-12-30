// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JourneyItemKind } from "@/db/schema";
import type { JourneyGroup, JourneyItem } from "@/recruit/journey.server";
import { stackListItems } from "@/testing/list-rects";
import {
	JourneyRequirements,
	type JourneyRequirementsProps,
} from "./journey-requirements";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const item = (
	id: string,
	name: string,
	kind: JourneyItemKind = "tick",
	note: string | null = null,
	routes: JourneyItem["routes"] = [],
): JourneyItem => ({ id, name, kind, note, routes });

const iiap = ["iiap-online-trad", "iiap-offsite-trad"] as const;

// the journey the migrations seed, verbatim
const journey: JourneyGroup[] = [
	{
		id: "career-preview",
		name: "Career preview",
		items: [item("cp", "Career preview", "dated")],
	},
	{
		id: "application",
		name: "Application",
		items: [
			item("app-form", "E-Licensing detail form"),
			item("app-id", "Proof of valid ID"),
			item("app-tin", "Proof of TIN"),
			item("app-sss", "Proof of SSS"),
		],
	},
	{
		id: "exam",
		name: "Exam",
		items: [
			item(
				"exam-form",
				"Registration form",
				"tick",
				"Form 0930 on IIAP routes, Excel file on IC routes",
			),
			item("exam-id", "Valid government ID"),
			item("exam-atd", "Authority to Deduct form"),
			item(
				"exam-0930",
				"Photo and e-signature on Form 0930",
				"tick",
				"IIAP routes",
				[...iiap],
			),
			item(
				"exam-photo",
				"1x1 or passport photo",
				"tick",
				"white background on IIAP routes, red on IC routes",
			),
			item("exam-review", "PRU Review certificate", "tick", "IIAP routes", [
				...iiap,
			]),
			item("exam-file", "IIAP registration file", "tick", "IIAP routes", [
				...iiap,
			]),
			item("exam-or", "Official receipt"),
			item("exam-fee", "Exam fee", "payment"),
			item("exam-registered", "Registered for the exam"),
			item("exam-sitting", "Exam sitting", "dated"),
			item("exam-results", "Results"),
		],
	},
	{
		id: "mtm-debriefing",
		name: "MTM debriefing",
		items: [
			item("mtm-paid", "Paid", "payment"),
			item("mtm-attended", "Debriefing", "dated"),
		],
	},
	{ id: "btc", name: "BTC", items: [item("btc-paid", "Paid", "payment")] },
	{
		id: "licensing",
		name: "Licensing",
		items: [item("lic-paid", "Paid", "payment")],
	},
	{
		id: "rop-1",
		name: "ROP 1",
		items: [item("ilt-1", "ILT 1", "dated"), item("ilt-2", "ILT 2", "dated")],
	},
	{
		id: "coding",
		name: "Coding",
		items: [
			item("coded-on", "Date coded", "coded-on", "from the Agent List import"),
			item("agent-code", "Agent code", "agent-code", "typed by the admin"),
		],
	},
];

beforeEach(() => {
	stackListItems();
});
afterEach(() => {
	vi.restoreAllMocks();
});

function mount(overrides: Partial<JourneyRequirementsProps> = {}) {
	const props: JourneyRequirementsProps = {
		journey,
		onAdd: vi.fn().mockResolvedValue({ ok: true, id: "new" }),
		onRename: vi.fn().mockResolvedValue({ ok: true }),
		onReorder: vi.fn().mockResolvedValue({ ok: true }),
		onMove: vi.fn().mockResolvedValue({ ok: true }),
		...overrides,
	};
	const user = userEvent.setup();
	const view = render(<JourneyRequirements {...props} />);
	return { ...view, props, user };
}

/**
 * the group picker opened from the keyboard: once an earlier test has moved the pointer, radix
 * measures a mouse press's pointerup by pageX/pageY, which jsdom leaves unset, and shuts the list
 */
async function openMove(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
	trigger = screen.getByRole("combobox", { name }),
) {
	trigger.focus();
	await user.keyboard("{Enter}");
}

/** lifts an item by its handle from the keyboard, moves it `steps` places, and drops it */
async function drag(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
	way: "up" | "down",
	steps = 1,
) {
	const handle = screen.getByRole("button", { name: `Reorder ${name}` });
	handle.focus();
	await user.keyboard(" ");
	for (let step = 0; step < steps; step++) {
		await user.keyboard(way === "up" ? "{ArrowUp}" : "{ArrowDown}");
	}
	await user.keyboard(" ");
	return handle;
}

const groupNamed = (name: string) => screen.getByRole("region", { name });

/** the row holding an item's name, read off the list the group draws */
const rowOf = (group: string, name: string) => {
	const row = within(groupNamed(group))
		.getAllByRole("listitem")
		.find((li) => within(li).queryByText(name, { exact: true }));
	if (!row) throw new Error(`no row ${name} in ${group}`);
	return row;
};

describe("JourneyRequirements, reading", () => {
	it("draws the eight groups in the funnel's order", () => {
		mount();
		expect(
			screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
		).toEqual([
			"Career preview",
			"Application",
			"Exam",
			"MTM debriefing",
			"BTC",
			"Licensing",
			"ROP 1",
			"Coding",
		]);
	});

	it("numbers the 25 requirements across the whole journey", () => {
		mount();
		const rows = screen.getAllByRole("listitem");
		expect(rows).toHaveLength(25);
		expect(
			within(rowOf("Exam", "Registration form")).getByText("6"),
		).toBeTruthy();
		expect(
			within(rowOf("MTM debriefing", "Paid")).getByText("18"),
		).toBeTruthy();
		expect(within(rowOf("Coding", "Agent code")).getByText("25")).toBeTruthy();
	});

	it("says what each kind records, and nothing beside a plain tick", () => {
		mount();
		expect(
			within(rowOf("Career preview", "Career preview")).getByText(
				"date per recruit",
			),
		).toBeInTheDocument();
		expect(
			within(rowOf("Exam", "Exam fee")).getByText("date and OR number"),
		).toBeInTheDocument();
		expect(
			within(rowOf("Coding", "Date coded")).getAllByText(
				"from the Agent List import",
			),
		).toHaveLength(1);
		const agentCode = rowOf("Coding", "Agent code");
		expect(within(agentCode).getAllByText("typed by the admin")).toHaveLength(
			1,
		);
		expect(
			within(agentCode).queryByText("from the Agent List import"),
		).toBeNull();
		expect(screen.getAllByText("date and OR number")).toHaveLength(4);
		expect(screen.getAllByText("date per recruit")).toHaveLength(5);
		expect(
			within(rowOf("Application", "Proof of TIN")).queryByText(/date|import/),
		).toBeNull();
	});

	it("shows each item's note", () => {
		mount();
		expect(
			within(rowOf("Exam", "1x1 or passport photo")).getByText(
				"white background on IIAP routes, red on IC routes",
			),
		).toBeInTheDocument();
	});

	it("marks a route-specific item with its routes rather than hiding it", () => {
		mount();
		for (const name of [
			"Photo and e-signature on Form 0930",
			"PRU Review certificate",
			"IIAP registration file",
		]) {
			expect(
				within(rowOf("Exam", name)).getByText(
					"Only on IIAP Online Traditional and IIAP Offsite Traditional",
				),
			).toBeInTheDocument();
		}
		expect(screen.getAllByText(/^Only on /)).toHaveLength(3);
	});

	it("shows no fee amount anywhere", () => {
		const { container } = mount();
		const text = container.textContent ?? "";
		expect(text).not.toMatch(/₱|\bfee amount\b/i);
		expect(text).not.toMatch(/\bP\s?\d|\d[\d,]*\s?(?:php|pesos?)\b/i);
	});
});

describe("JourneyRequirements, controls", () => {
	it("offers no rename or move on the coding pair, and marks them fixed", () => {
		mount();
		for (const name of ["Date coded", "Agent code"]) {
			const row = rowOf("Coding", name);
			expect(within(row).queryAllByRole("button")).toEqual([]);
			expect(within(row).queryByRole("combobox")).toBeNull();
			expect(within(row).getByRole("img", { name: "Fixed" })).toBeTruthy();
		}
	});

	it("has no delete anywhere and no control on a group itself", () => {
		mount();
		expect(screen.queryAllByRole("button", { name: /delete|remove/i })).toEqual(
			[],
		);
		expect(screen.queryByRole("button", { name: /add group/i })).toBeNull();
		for (const heading of screen.getAllByRole("heading", { level: 2 })) {
			expect(within(heading).queryAllByRole("button")).toEqual([]);
		}
		// per group, only the add
		expect(
			screen.getAllByRole("button", { name: /^Add requirement to / }),
		).toHaveLength(8);
		expect(
			screen.queryAllByRole("button", { name: /^Edit (Exam|Coding|BTC)$/ }),
		).toEqual([]);
	});

	it("adds a plain requirement to its group", async () => {
		const { props, user } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add requirement to Application" }),
		);
		const dialog = screen.getByRole("dialog");
		await user.type(
			within(dialog).getByLabelText("Requirement"),
			"NBI clearance",
		);
		await user.click(within(dialog).getByRole("radio", { name: "A tick" }));
		await user.click(
			within(dialog).getByRole("button", { name: "Add requirement" }),
		);
		expect(props.onAdd).toHaveBeenCalledWith({
			group: "application",
			name: "NBI clearance",
			kind: "tick",
			note: null,
		});
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"“NBI clearance” added to Application.",
		);
	});

	it("adds a dated requirement", async () => {
		const { props, user } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add requirement to BTC" }),
		);
		const dialog = screen.getByRole("dialog");
		await user.type(within(dialog).getByLabelText("Requirement"), "Attended");
		await user.click(
			within(dialog).getByRole("radio", { name: "A dated tick" }),
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add requirement" }),
		);
		expect(props.onAdd).toHaveBeenCalledWith({
			group: "btc",
			name: "Attended",
			kind: "dated",
			note: null,
		});
	});

	it("offers only the two kinds an add may make", async () => {
		const { user } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add requirement to Exam" }),
		);
		expect(
			within(screen.getByRole("dialog"))
				.getAllByRole("radio")
				.map((option) => option.textContent),
		).toEqual(["A tick", "A dated tick"]);
	});

	it("edits an item's name by its id", async () => {
		const { props, user } = mount();
		await user.click(screen.getByRole("button", { name: "Edit Proof of TIN" }));
		const box = within(screen.getByRole("dialog")).getByLabelText("Name");
		expect(box).toHaveValue("Proof of TIN");
		await user.clear(box);
		await user.type(box, "TIN ID");
		await user.click(screen.getByRole("button", { name: "Save" }));
		expect(props.onRename).toHaveBeenCalledWith({
			itemId: "app-tin",
			name: "TIN ID",
			note: null,
		});
	});

	it("hands focus back to the press that opened the add or the edit", async () => {
		const { user } = mount();
		const add = screen.getByRole("button", {
			name: "Add requirement to Application",
		});
		await user.click(add);
		await user.keyboard("{Escape}");
		expect(add).toHaveFocus();

		const edit = screen.getByRole("button", { name: "Edit Proof of TIN" });
		await user.click(edit);
		await user.type(
			within(screen.getByRole("dialog")).getByLabelText("Name"),
			" card",
		);
		await user.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(edit).toHaveFocus());
	});

	it("sets a subtitle on an edit, and clears it when left blank", async () => {
		const { props, user } = mount();
		await user.click(screen.getByRole("button", { name: "Edit Proof of TIN" }));
		const subtitle = within(screen.getByRole("dialog")).getByLabelText(
			"Subtitle (optional)",
		);
		expect(subtitle).toHaveValue("");
		await user.type(subtitle, "  BIR Form 1902  ");
		await user.click(screen.getByRole("button", { name: "Save" }));
		expect(props.onRename).toHaveBeenLastCalledWith({
			itemId: "app-tin",
			name: "Proof of TIN",
			note: "BIR Form 1902",
		});

		await user.click(
			screen.getByRole("button", { name: "Edit Registration form" }),
		);
		const held = within(screen.getByRole("dialog")).getByLabelText(
			"Subtitle (optional)",
		);
		expect(held).toHaveValue(
			"Form 0930 on IIAP routes, Excel file on IC routes",
		);
		await user.clear(held);
		await user.click(screen.getByRole("button", { name: "Save" }));
		expect(props.onRename).toHaveBeenLastCalledWith({
			itemId: "exam-form",
			name: "Registration form",
			note: null,
		});
	});

	it("refuses a subtitle past 120 characters, at its box", async () => {
		const { props, user } = mount();
		await user.click(screen.getByRole("button", { name: "Edit Proof of TIN" }));
		const subtitle = within(screen.getByRole("dialog")).getByLabelText(
			"Subtitle (optional)",
		);
		await user.click(subtitle);
		await user.paste("x".repeat(121));
		await user.click(screen.getByRole("button", { name: "Save" }));
		expect(subtitle).toHaveAccessibleDescription(
			"Keep the note to 120 characters",
		);
		expect(props.onRename).not.toHaveBeenCalled();
	});

	it("adds a requirement with a subtitle", async () => {
		const { props, user } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add requirement to Application" }),
		);
		const dialog = screen.getByRole("dialog");
		await user.type(
			within(dialog).getByLabelText("Requirement"),
			"NBI clearance",
		);
		await user.click(within(dialog).getByRole("radio", { name: "A tick" }));
		await user.type(
			within(dialog).getByLabelText("Subtitle (optional)"),
			"issued this year",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add requirement" }),
		);
		expect(props.onAdd).toHaveBeenCalledWith({
			group: "application",
			name: "NBI clearance",
			kind: "tick",
			note: "issued this year",
		});
	});

	it("opens the group list against its trigger, not over it", async () => {
		const { user } = mount();
		await openMove(user, "Move Official receipt to another group");
		// item-aligned positioning needs a SelectValue the trigger does not carry, and parks the list off-screen
		expect(
			document.querySelector("[data-slot=select-content]"),
		).toHaveAttribute("data-align-trigger", "false");
	});

	it("drags an item up by sending its group's whole new order", async () => {
		const { props, user } = mount();
		await drag(user, "Proof of TIN", "up");
		expect(props.onReorder).toHaveBeenCalledWith({
			group: "application",
			orderedIds: ["app-form", "app-tin", "app-id", "app-sss"],
		});
	});

	it("drags an item down the same way, and more than one place", async () => {
		const { props, user } = mount();
		await drag(user, "E-Licensing detail form", "down", 2);
		expect(props.onReorder).toHaveBeenCalledWith({
			group: "application",
			orderedIds: ["app-id", "app-tin", "app-form", "app-sss"],
		});
	});

	it("draws the dropped order before the re-read arrives", async () => {
		const { user } = mount({ onReorder: () => new Promise(() => {}) });
		await drag(user, "Proof of SSS", "up");
		const names = within(groupNamed("Application"))
			.getAllByRole("listitem")
			.map((row) => within(row).getByRole("button", { name: /^Reorder / }));
		expect(names.map((handle) => handle.getAttribute("aria-label"))).toEqual([
			"Reorder E-Licensing detail form",
			"Reorder Proof of valid ID",
			"Reorder Proof of SSS",
			"Reorder Proof of TIN",
		]);
	});

	it("sends nothing for a drop back where it started", async () => {
		const { props, user } = mount();
		await drag(user, "E-Licensing detail form", "up");
		expect(props.onReorder).not.toHaveBeenCalled();
	});

	it("draws no handle in a group with one item", () => {
		mount();
		expect(
			within(groupNamed("BTC")).queryByRole("button", { name: /^Reorder / }),
		).toBeNull();
	});

	it("tells a screen reader how to drag", () => {
		mount();
		expect(
			screen.getByRole("button", { name: "Reorder Proof of TIN" }),
		).toHaveAccessibleDescription(/press space to pick up/);
	});

	it("moves an item to another group, offering the other seven", async () => {
		const { props, user } = mount();
		await openMove(user, "Move Official receipt to another group");
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual([
			"Career preview",
			"Application",
			"MTM debriefing",
			"BTC",
			"Licensing",
			"ROP 1",
			"Coding",
		]);
		await user.click(screen.getByRole("option", { name: "BTC" }));
		expect(props.onMove).toHaveBeenCalledWith({
			itemId: "exam-or",
			toGroup: "btc",
		});
	});

	it("draws no handle beside the coding pair when only one item could move", () => {
		mount({
			journey: journey.map((group) =>
				group.id === "coding"
					? { ...group, items: [...group.items, item("extra", "Oath")] }
					: group,
			),
		});
		expect(
			within(groupNamed("Coding")).queryByRole("button", { name: /^Reorder / }),
		).toBeNull();
	});

	it("drops nothing past a coding item", async () => {
		const { props, user } = mount({
			journey: journey.map((group) =>
				group.id === "coding"
					? {
							...group,
							items: [
								...group.items,
								item("extra", "Oath"),
								item("extra-2", "Photo"),
							],
						}
					: group,
			),
		});
		await drag(user, "Oath", "up");
		expect(props.onReorder).not.toHaveBeenCalled();
		await drag(user, "Photo", "up");
		expect(props.onReorder).toHaveBeenCalledWith({
			group: "coding",
			orderedIds: ["coded-on", "agent-code", "extra-2", "extra"],
		});
	});

	it("hands focus back to the handle once the re-read draws the item in its new place", async () => {
		const { rerender, props, user } = mount();
		await drag(user, "Proof of TIN", "up");
		const reordered = journey.map((group) =>
			group.id === "application"
				? {
						...group,
						items: ["app-form", "app-tin", "app-id", "app-sss"].map(
							(id) =>
								group.items.find((entry) => entry.id === id) as JourneyItem,
						),
					}
				: group,
		);
		rerender(<JourneyRequirements {...props} journey={reordered} />);
		expect(
			screen.getByRole("button", { name: "Reorder Proof of TIN" }),
		).toHaveFocus();
	});
});

describe("JourneyRequirements, refusals", () => {
	it("names the item holding a name, at the box it was typed in", async () => {
		const { user } = mount({
			onAdd: vi.fn().mockResolvedValue({
				ok: false,
				reason: "duplicate_name",
				held: { id: "app-tin", name: "Proof of TIN" },
			}),
		});
		await user.click(
			screen.getByRole("button", { name: "Add requirement to Application" }),
		);
		const dialog = screen.getByRole("dialog");
		const box = within(dialog).getByLabelText("Requirement");
		await user.type(box, "proof of tin");
		await user.click(within(dialog).getByRole("radio", { name: "A tick" }));
		await user.click(
			within(dialog).getByRole("button", { name: "Add requirement" }),
		);
		expect(box).toHaveAccessibleDescription(
			"Application already has “Proof of TIN”.",
		);
		expect(box).toHaveFocus();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("names the item holding a name on an edit", async () => {
		const { user } = mount({
			onRename: vi.fn().mockResolvedValue({
				ok: false,
				reason: "duplicate_name",
				held: { id: "app-sss", name: "Proof of SSS" },
			}),
		});
		await user.click(screen.getByRole("button", { name: "Edit Proof of TIN" }));
		const box = within(screen.getByRole("dialog")).getByLabelText("Name");
		await user.clear(box);
		await user.type(box, "proof of sss");
		await user.click(screen.getByRole("button", { name: "Save" }));
		expect(box).toHaveAccessibleDescription(
			"Application already has “Proof of SSS”.",
		);
	});

	it("names the holder in the group a move was headed for, beside the move", async () => {
		const { user } = mount({
			onMove: vi.fn().mockResolvedValue({
				ok: false,
				reason: "duplicate_name",
				held: { id: "btc-paid", name: "Paid" },
			}),
		});
		const row = rowOf("Licensing", "Paid");
		const move = within(row).getByRole("combobox", {
			name: "Move Paid to another group",
		});
		await openMove(user, "Move Paid to another group", move);
		await user.click(screen.getByRole("option", { name: "BTC" }));
		expect(move).toHaveAccessibleDescription("BTC already has “Paid”.");
		expect(within(row).getByText("BTC already has “Paid”.")).toBeTruthy();
	});

	it("explains the coding pair stays put, beside the press that met it", async () => {
		const { user } = mount({
			onReorder: vi.fn().mockResolvedValue({
				ok: false,
				reason: "fixed_item",
				item: { id: "agent-code", name: "Agent code" },
			}),
		});
		// only a stale page can send this: the screen already holds a drop past a fixed item
		const handle = await drag(user, "Results", "up");
		expect(handle).toHaveAccessibleDescription(
			/“Agent code” stays where it is: the coding pair is fixed, and nothing moves past it\.$/,
		);
	});

	it("asks for a reload when the group changed under the order", async () => {
		const { user } = mount({
			onReorder: vi
				.fn()
				.mockResolvedValue({ ok: false, reason: "wrong_items", held: [] }),
		});
		const handle = await drag(user, "Proof of valid ID", "down");
		expect(handle).toHaveAccessibleDescription(
			/This group changed since the page loaded\. Reload the page, then try again\.$/,
		);
		expect(
			within(rowOf("Application", "Proof of valid ID")).getByText(
				/Reload the page/,
			),
		).toBeTruthy();
		// the refused drop snaps back to the order the page holds
		expect(
			within(groupNamed("Application"))
				.getAllByRole("button", { name: /^Reorder / })
				.map((handle) => handle.getAttribute("aria-label")),
		).toEqual([
			"Reorder E-Licensing detail form",
			"Reorder Proof of valid ID",
			"Reorder Proof of TIN",
			"Reorder Proof of SSS",
		]);
	});
});
