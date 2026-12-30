// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Occupation } from "@/activity/catalogue.server";
import {
	ScheduleAppointmentSheet,
	type ScheduleDraft,
	type ScheduleOutcome,
} from "./schedule-appointment-sheet";

/** the unit's own list, in the order the composer put it in */
const OCCUPATIONS: Occupation[] = [
	{ id: "doctor", name: "Doctor" },
	{ id: "nurse", name: "Nurse" },
	{ id: "ofw", name: "OFW" },
];

const trigger = () =>
	screen.getByRole("button", { name: "Schedule an appointment" });
const alias = () => screen.getByLabelText("Client");
const date = () => screen.getByLabelText(/^Date/);
const press = () => screen.getByRole("button", { name: "Schedule it" });
/** the clipped region ScrollFade draws; the press below it is what has to stay reachable */
const scrolls = () => document.querySelector(".edge-fade");

/** mounts Home's press and opens the sheet from it, as the agent does */
async function openSheet(
	onSchedule: (draft: ScheduleDraft) => Promise<ScheduleOutcome> = vi.fn(
		async () => ({ ok: true }) as ScheduleOutcome,
	),
	occupations: Occupation[] = OCCUPATIONS,
) {
	const user = userEvent.setup();
	render(
		<ScheduleAppointmentSheet
			occupations={occupations}
			onSchedule={onSchedule}
		/>,
	);
	await user.click(trigger());
	return { user, onSchedule };
}

describe("ScheduleAppointmentSheet", () => {
	it("starts a client on an alias alone, with every other field skipped", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Dr. Mango");
		await user.click(press());

		expect(onSchedule).toHaveBeenCalledWith({ alias: "Dr. Mango" });
	});

	it("carries each optional field the agent does fill in", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Kuya Engr");
		fireEvent.change(date(), { target: { value: "2026-10-03" } });
		await user.click(screen.getByRole("radio", { name: "Nurse" }));
		await user.click(screen.getByRole("radio", { name: "Warm" }));
		await user.type(screen.getByLabelText(/^Referred by/), "Ate Liza");
		await user.click(press());

		expect(onSchedule).toHaveBeenCalledWith({
			alias: "Kuya Engr",
			scheduledOn: "2026-10-03",
			occupationId: "nurse",
			warmth: "warm",
			referrerAlias: "Ate Liza",
		});
	});

	it("marks the alias at its own box and asks for nothing else", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		// dirty enough to press, and blank where the one required field is
		await user.type(alias(), " ");
		await user.click(press());

		expect(onSchedule).not.toHaveBeenCalled();
		expect(alias()).toHaveAttribute("aria-invalid", "true");
		expect(alias()).toHaveAccessibleDescription(/Enter a nickname\./);
		expect(alias()).toHaveFocus();
		// the correction pass: the mark clears as the nickname is typed
		await user.type(alias(), "Doc");
		expect(alias()).not.toHaveAttribute("aria-invalid");
	});

	it("asks for the nickname on a press with nothing typed yet", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		// the refusal is drawn and empty until something refuses, and nothing hides it meanwhile
		const refusal = screen.getByRole("alert");
		expect(refusal).toBeEmptyDOMElement();
		expect(refusal.className).toBe("");

		await user.click(press());

		expect(onSchedule).not.toHaveBeenCalled();
		expect(alias()).toHaveAttribute("aria-invalid", "true");
		expect(alias()).toHaveAccessibleDescription(/Enter a nickname\./);
		expect(alias()).toHaveFocus();
	});

	it("keeps the privacy instruction at the box the alias is typed into", async () => {
		await openSheet();
		const note = screen.getByText(/Never put your client's real name/);

		expect(alias()).toHaveAccessibleDescription(
			"Never put your client's real name on this app. Use a nickname only you will recognise.",
		);
		// adjacent, not a footer: the note and the box sit in the same field
		expect(note.closest("[data-slot=field]")).toContainElement(alias());
	});

	it("stores a job typed under Other as free text, and sends no list id with it", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Tita Baker");
		await user.click(screen.getByRole("radio", { name: "Other…" }));
		await user.type(screen.getByLabelText("Their job"), "Panadera");
		await user.click(press());

		expect(onSchedule).toHaveBeenCalledWith({
			alias: "Tita Baker",
			occupationOther: "Panadera",
		});
	});

	it("takes a job from the list or a typed one, never both", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);
		await user.type(alias(), "Doc Ramos");

		await user.click(screen.getByRole("radio", { name: "Other…" }));
		await user.type(screen.getByLabelText("Their job"), "Panadera");
		await user.click(screen.getByRole("radio", { name: "Doctor" }));

		// the box the list choice does not submit is gone, and so is what was typed into it
		expect(screen.queryByLabelText("Their job")).toBeNull();
		await user.click(press());
		expect(onSchedule).toHaveBeenCalledWith({
			alias: "Doc Ramos",
			occupationId: "doctor",
		});
	});

	it("gives the occupation back once a chosen pill is pressed again", async () => {
		const onSchedule = vi.fn(async () => ({ ok: true }) as ScheduleOutcome);
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Doc Ramos");
		await user.click(screen.getByRole("radio", { name: "Doctor" }));
		await user.click(screen.getByRole("radio", { name: "Doctor" }));
		await user.click(press());

		expect(onSchedule).toHaveBeenCalledWith({ alias: "Doc Ramos" });
	});

	it("leaves the picker out while the unit has named no jobs", async () => {
		await openSheet(undefined, []);
		expect(screen.queryByRole("radio", { name: "Other…" })).toBeNull();
		// cold and warm are the two that remain
		expect(
			screen.getAllByRole("radio").map((choice) => choice.textContent),
		).toEqual(["Cold", "Warm"]);
	});

	it("words a refusal at the press and leaves the form standing", async () => {
		const onSchedule = vi.fn(
			async () => ({ ok: false, problem: "unavailable" }) as ScheduleOutcome,
		);
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Dr. Mango");
		await user.click(press());

		expect(screen.getByRole("alert")).toHaveTextContent(
			"That didn't save. Try again.",
		);
		expect(press()).toHaveAccessibleDescription("That didn't save. Try again.");
		expect(alias()).toHaveValue("Dr. Mango");
	});

	it("words a write that never answers the same way", async () => {
		const onSchedule = vi.fn(async () => {
			throw new Error("offline");
		});
		const { user } = await openSheet(onSchedule);

		await user.type(alias(), "Dr. Mango");
		await user.click(press());

		expect(screen.getByRole("alert")).toHaveTextContent(
			"That didn't save. Try again.",
		);
	});

	it("asks for no phone, no email, no address and no birthday", async () => {
		await openSheet();
		const sheet = screen.getByRole("dialog");

		expect(sheet.querySelector("input[type=file]")).toBeNull();
		expect(sheet.querySelector("input[type=email]")).toBeNull();
		expect(sheet.querySelector("input[type=tel]")).toBeNull();
		expect(
			within(sheet).queryByText(/phone|email|address|birthday|photo|proof/i),
		).toBeNull();
	});

	it("shows no points and nothing that reads as a counted step", async () => {
		await openSheet();
		expect(
			within(screen.getByRole("dialog")).queryByText(
				/points|stage|funnel|approach/i,
			),
		).toBeNull();
	});

	it("keeps the press below the scrolling fields, not inside them", async () => {
		await openSheet();
		const region = scrolls();

		expect(region).toHaveClass("overflow-y-auto");
		expect(region?.contains(alias())).toBe(true);
		expect(region?.contains(press())).toBe(false);
		expect(screen.getByRole("dialog")).toHaveClass("max-h-(--dialog-max-h)");
	});

	it("caps its width rather than stretching to a desktop window", async () => {
		await openSheet();
		// side=bottom is inset-x-0: uncapped, the fields and the press run the window's whole
		// width. jsdom lays out nothing, so the class is what it can prove
		expect(screen.getByRole("dialog")).toHaveClass(
			"mx-auto",
			"max-w-(--dialog-w)",
		);
	});

	it("hands focus back to Home's press when the sheet is escaped", async () => {
		const { user } = await openSheet();

		await user.keyboard("{Escape}");

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(trigger()).toHaveFocus();
	});

	it("opens on a blank form, never on the client last typed", async () => {
		const { user } = await openSheet();

		await user.type(alias(), "Dr. Mango");
		await user.keyboard("{Escape}");
		await user.click(trigger());

		expect(alias()).toHaveValue("");
	});
});
