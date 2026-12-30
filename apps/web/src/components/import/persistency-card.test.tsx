// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PersistencyMonth } from "@/carrier/persistency.server";
import { PersistencyCard, type PersistencyCardProps } from "./persistency-card";

const AUGUST: PersistencyMonth = {
	month: "2026-08",
	entries: [
		{ agentCode: "70180042", name: "Divina Grace Espino", rate: 86.5 },
		{ agentCode: "70180077", name: "Rowena Lim", rate: null },
		{ agentCode: "70180099", name: "Teresita Fajardo", rate: 91 },
	],
	entered: 2,
	lastEdit: { by: "Alex Mendoza", at: "2026-09-12" },
};

function mount(overrides: Partial<PersistencyCardProps> = {}) {
	const props: PersistencyCardProps = {
		month: AUGUST,
		months: ["2026-09", "2026-08", "2026-07"],
		onPickMonth: vi.fn(),
		pending: false,
		onSave: vi.fn(async () => {}),
		...overrides,
	};
	render(<PersistencyCard {...props} />);
	return props;
}

const box = (name: string) =>
	screen.getByRole("textbox", { name: `${name} Rate (%)` });

const save = () => screen.getByRole("button", { name: /^Save rates/ });

/**
 * opened from the keyboard: under jsdom a pointer-driven open lands once per file and every later
 * one leaves the trigger closed, however the one before it was dismissed
 */
const pickMonth = async (
	user: ReturnType<typeof userEvent.setup>,
	label: string,
) => {
	screen.getByRole("combobox", { name: /^Month/ }).focus();
	await user.keyboard("{Enter}");
	await screen.findAllByRole("option");
	await user.click(screen.getByRole("option", { name: label }));
};

describe("PersistencyCard", () => {
	it("opens on the month it was handed, one row per agent, blanks where nothing is entered", () => {
		mount();
		expect(screen.getByRole("combobox", { name: /^Month/ })).toHaveTextContent(
			"August 2026",
		);
		expect(
			screen.getAllByRole("columnheader").map((head) => head.textContent),
		).toEqual(["Agent", "Rate (%)"]);
		expect(box("Divina Grace Espino")).toHaveValue("86.5");
		expect(box("Teresita Fajardo")).toHaveValue("91");
		// the code sits beside the name, outside the box's label
		expect(box("Divina Grace Espino").closest("tr")).toHaveTextContent(
			"Divina Grace Espino70180042",
		);
		// nothing entered is blank, never 0%
		expect(box("Rowena Lim")).toHaveValue("");
		expect(box("Rowena Lim")).toHaveAttribute("placeholder", "Not entered");
	});

	it("counts what the read says, not what is typed, and dates the last edit", async () => {
		const user = userEvent.setup();
		mount();
		const caption = screen.getByText(/entered/).closest("p") as HTMLElement;
		expect(within(caption).getByText("2 of 3 entered")).toBeVisible();
		expect(within(caption).getByText("From Pru")).toBeVisible();
		// the day of the last edit heads the card, beside Save rates, not in the caption
		expect(screen.getByText("Last edited 12 Sep")).toBeVisible();

		await user.type(box("Rowena Lim"), "77");
		expect(within(caption).getByText("2 of 3 entered")).toBeVisible();
	});

	it("puts Save rates and the last edit above the table, and keeps them through a search", async () => {
		const user = userEvent.setup();
		mount();
		const table = screen.getByRole("table", { name: "Persistency by agent" });
		const follows = (node: Node) =>
			Boolean(
				node.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
			);
		expect(follows(save())).toBe(true);
		expect(follows(screen.getByText("Last edited 12 Sep"))).toBe(true);

		await user.type(
			screen.getByRole("textbox", { name: "Search agents" }),
			"zz",
		);
		expect(save()).toBeVisible();
		expect(screen.getByText("Last edited 12 Sep")).toBeVisible();
	});

	it("filters the rows by name and says when no one matches", async () => {
		const user = userEvent.setup();
		mount();
		const search = screen.getByRole("textbox", { name: "Search agents" });

		await user.type(search, "lim");
		expect(screen.getByRole("status")).toHaveTextContent("1 match");
		expect(box("Rowena Lim")).toBeVisible();
		expect(
			screen.queryByRole("textbox", { name: "Teresita Fajardo Rate (%)" }),
		).toBeNull();

		await user.clear(search);
		await user.type(search, "Reyes");
		expect(screen.getByRole("status")).toHaveTextContent("0 matches");
		expect(screen.getByText("No one matches that search.")).toBeVisible();
		expect(screen.queryAllByRole("textbox", { name: /Rate/ })).toHaveLength(0);

		await user.click(screen.getByRole("button", { name: "Clear search" }));
		expect(box("Divina Grace Espino")).toBeVisible();
	});

	it("sorts by rate from the highest, a blank last, and back to a to z by name", async () => {
		const user = userEvent.setup();
		mount();
		const order = () =>
			screen
				.getAllByRole("textbox", { name: / Rate \(%\)$/ })
				.map((input) => (input as HTMLInputElement).value);
		const sortBy = async (label: string) => {
			screen.getByRole("combobox", { name: /^Sort/ }).focus();
			await user.keyboard("{Enter}");
			await screen.findAllByRole("option");
			await user.click(screen.getByRole("option", { name: label }));
		};

		expect(order()).toEqual(["86.5", "", "91"]);
		await sortBy("Rate (high to low)");
		expect(order()).toEqual(["91", "86.5", ""]);
		await sortBy("Name (A–Z)");
		expect(order()).toEqual(["86.5", "", "91"]);
	});

	it("leaves a row where it is while its box is typed in under the rate sort", async () => {
		const user = userEvent.setup();
		mount();
		const order = () =>
			screen
				.getAllByRole("textbox", { name: / Rate \(%\)$/ })
				.map((input) => (input as HTMLInputElement).value);
		screen.getByRole("combobox", { name: /^Sort/ }).focus();
		await user.keyboard("{Enter}");
		await screen.findAllByRole("option");
		await user.click(
			screen.getByRole("option", { name: "Rate (high to low)" }),
		);
		expect(order()).toEqual(["91", "86.5", ""]);

		// 99 would top the saved 91 if the order read what is typed
		await user.type(box("Rowena Lim"), "99");

		expect(order()).toEqual(["91", "86.5", "99"]);
	});

	it("saves when Enter is pressed in a rate box", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.type(box("Rowena Lim"), "77{Enter}");

		await waitFor(() =>
			expect(onSave).toHaveBeenCalledWith([
				{ agentCode: "70180077", rate: 77 },
			]),
		);
	});

	it("does not save when Enter is pressed in the search box", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.type(box("Rowena Lim"), "77");
		await user.type(
			screen.getByRole("textbox", { name: "Search agents" }),
			"rowena{Enter}",
		);

		expect(onSave).not.toHaveBeenCalled();
	});

	it("saves a rate typed on a row the search has since hidden", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();
		const search = screen.getByRole("textbox", { name: "Search agents" });

		await user.type(box("Rowena Lim"), "77");
		await user.type(search, "teresita");
		await user.click(save());

		await waitFor(() =>
			expect(onSave).toHaveBeenCalledWith([
				{ agentCode: "70180077", rate: 77 },
			]),
		);
	});

	it("clears the search and focuses a refused rate the search had hidden", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();
		const search = screen.getByRole("textbox", { name: "Search agents" });

		await user.type(box("Rowena Lim"), "120");
		await user.type(search, "teresita");
		await user.click(save());

		await waitFor(() => expect(box("Rowena Lim")).toHaveFocus());
		expect(search).toHaveValue("");
		expect(screen.getByText("Enter a rate from 0 to 100")).toBeVisible();
		expect(onSave).not.toHaveBeenCalled();
	});

	it("focuses a refused rate already on screen, leaving the search alone", async () => {
		const user = userEvent.setup();
		mount();
		const search = screen.getByRole("textbox", { name: "Search agents" });

		await user.type(box("Rowena Lim"), "120");
		await user.type(search, "rowena");
		await user.click(save());

		await waitFor(() => expect(box("Rowena Lim")).toHaveFocus());
		expect(search).toHaveValue("rowena");
	});

	it("keeps focus on the search when it is cleared", async () => {
		const user = userEvent.setup();
		mount();
		const search = screen.getByRole("textbox", { name: "Search agents" });

		await user.type(search, "lim");
		await user.click(screen.getByRole("button", { name: "Clear search" }));

		expect(search).toHaveValue("");
		expect(search).toHaveFocus();
	});

	it("carries no last-edit clause on a month nobody has typed", () => {
		mount({
			month: {
				...AUGUST,
				entries: AUGUST.entries.map((line) => ({ ...line, rate: null })),
				entered: 0,
				lastEdit: null,
			},
		});
		const caption = screen
			.getByText("0 of 3 entered")
			.closest("p") as HTMLElement;
		expect(within(caption).getByText("0 of 3 entered")).toBeVisible();
		expect(within(caption).getByText("From Pru")).toBeVisible();
		expect(screen.queryByText(/Last edited/)).toBeNull();
	});

	it("sends the typed rate and the emptied box, and leaves the untouched lines alone", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.clear(box("Divina Grace Espino"));
		await user.type(box("Divina Grace Espino"), "88");
		// an emptied box is how a month's entry is taken back
		await user.clear(box("Teresita Fajardo"));
		await user.click(save());

		expect(onSave).toHaveBeenCalledWith([
			{ agentCode: "70180042", rate: 88 },
			{ agentCode: "70180099", rate: null },
		]);
	});

	it("keeps a fractional rate", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.clear(box("Divina Grace Espino"));
		await user.type(box("Divina Grace Espino"), "92.75");
		await user.click(save());

		expect(onSave).toHaveBeenCalledWith([
			{ agentCode: "70180042", rate: 92.75 },
		]);
	});

	it("refuses a rate out of range at the box, and sends nothing", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.type(box("Rowena Lim"), "120");
		await user.click(save());

		expect(await screen.findByText("Enter a rate from 0 to 100")).toBeVisible();
		expect(box("Rowena Lim")).toHaveAttribute("aria-invalid", "true");
		expect(onSave).not.toHaveBeenCalled();
	});

	it("refuses a word at the box, and sends nothing", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();

		await user.type(box("Rowena Lim"), "pending");
		await user.click(save());

		expect(await screen.findByText("Enter a rate from 0 to 100")).toBeVisible();
		expect(onSave).not.toHaveBeenCalled();
	});

	it("says a refused save at the press, and keeps what was typed", async () => {
		const user = userEvent.setup();
		mount({ onSave: vi.fn().mockRejectedValue(new Error("d1 is down")) });

		await user.type(box("Rowena Lim"), "77");
		await user.click(save());

		const refusal = await screen.findByText(
			"The rates didn't save. Try again.",
		);
		expect(refusal).toBeVisible();
		expect(save()).toHaveAttribute("aria-describedby", refusal.id);
		expect(box("Rowena Lim")).toHaveValue("77");
	});

	it("tells the route which month to read", async () => {
		const user = userEvent.setup();
		const { onPickMonth } = mount();

		await pickMonth(user, "July 2026");

		expect(onPickMonth).toHaveBeenCalledWith("2026-07");
	});

	it("asks before a month change throws an unsaved rate away", async () => {
		const user = userEvent.setup();
		const { onPickMonth } = mount();

		await user.type(box("Rowena Lim"), "77");
		await pickMonth(user, "July 2026");

		expect(onPickMonth).not.toHaveBeenCalled();
		const dialog = screen.getByRole("dialog");
		expect(
			within(dialog).getByText("Leave August 2026 without saving?"),
		).toBeVisible();

		const discard = within(dialog).getByRole("button", {
			name: "Discard and switch",
		});
		expect(discard).toHaveAttribute("data-variant", "destructive");
		await user.click(discard);
		expect(onPickMonth).toHaveBeenCalledWith("2026-07");
	});

	it("hands focus back to the month picker when she stays", async () => {
		const user = userEvent.setup();
		mount();

		await user.type(box("Rowena Lim"), "77");
		await pickMonth(user, "July 2026");
		await user.click(screen.getByRole("button", { name: "Stay here" }));

		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: /^Month/ })).toHaveFocus(),
		);
	});

	it("holds the card while the picked month is still being read", async () => {
		const user = userEvent.setup();
		mount({ pending: true });

		const rate = box("Rowena Lim");
		expect(rate).toHaveAttribute("aria-disabled", "true");
		expect(save()).toHaveAttribute("aria-disabled", "true");

		await user.type(rate, "77");
		expect(rate).toHaveValue("");
	});

	it("says so when the month has nobody in force", () => {
		mount({
			month: { month: "2026-08", entries: [], entered: 0, lastEdit: null },
		});
		expect(screen.getByText("Nobody to enter a rate for")).toBeVisible();
		expect(screen.queryByRole("table")).toBeNull();
		expect(screen.queryByRole("button", { name: /^Save rates/ })).toBeNull();
		expect(screen.getByText("From Pru")).toBeVisible();
	});
});
