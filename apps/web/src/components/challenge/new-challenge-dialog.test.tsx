// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PRESETS } from "@/challenge/presets";
import type {
	CreateChallengeFromResult,
	PresetsRead,
} from "@/challenge/start-challenge.server";
import { pickRange, pressDay } from "@/testing/pick-range";
import {
	NewChallengeDialog,
	type NewChallengeDialogProps,
} from "./new-challenge-dialog";

const presets: PresetsRead = {
	posters: PRESETS.map((preset) => ({
		...preset,
		rows: preset.rows.map((row) => ({ ...row, missing: null })),
	})),
	earlier: [
		{
			id: "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b",
			title: "May Sprint",
			startDate: "2026-05-01",
			endDate: "2026-05-31",
			rowCount: 7,
		},
		{
			id: "6d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6",
			title: "March Push",
			startDate: "2026-03-01",
			endDate: "2026-03-31",
			rowCount: 1,
		},
	],
};

const landed: CreateChallengeFromResult = {
	ok: true,
	id: "c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f",
	skipped: [],
};

function setup(overrides: Partial<NewChallengeDialogProps> = {}) {
	const props: NewChallengeDialogProps = {
		presets,
		onCreate: vi.fn(async () => ({ ok: true as const, id: "new" })),
		onStartFrom: vi.fn(async () => landed),
		composerLink: (id, children) => (
			<a href={`/challenges/${id}/compose`}>{children}</a>
		),
		onOpenChange: vi.fn(),
		...overrides,
	};
	const user = userEvent.setup();
	render(<NewChallengeDialog {...props} />);
	return {
		props,
		user,
		dialog: screen.getByRole("dialog", { name: "New challenge" }),
	};
}

/** a choice's own row: the press and what is said under it */
const rowOf = (press: HTMLElement) => {
	const row = press.closest("li");
	if (!row) throw new Error("expected the press inside its row");
	return within(row);
};

async function dateAndStart(
	user: ReturnType<typeof userEvent.setup>,
	dialog: HTMLElement,
	[start, end]: [string, string],
) {
	await pickRange(user, start, end);
	await user.click(
		within(dialog).getByRole("button", { name: "Start challenge" }),
	);
}

/** the chooser's one list; a poster's left-out lines nest their own inside it */
function choicesIn(region: HTMLElement) {
	const [list] = within(region).getAllByRole("list");
	if (list === undefined) throw new Error("no list of choices");
	return list;
}

describe("NewChallengeDialog, choosing where to start", () => {
	it("lists the three posters, then each of the unit's own challenges, under one heading", () => {
		const { dialog } = setup();
		const region = within(dialog).getByRole("region", {
			name: "Start from existing",
		});
		expect(within(dialog).getAllByRole("region")).toEqual([region]);
		const list = choicesIn(region);
		const titles = within(list)
			.getAllByRole("button")
			.map((press) => press.textContent);
		expect(titles).toEqual([
			"April Running Man",
			"Reward Yourself",
			"Rookie K.A.S.H Passport",
			"May Sprint",
			"March Push",
		]);
		expect(
			within(list).getByRole("button", { name: "May Sprint" }),
		).toHaveAccessibleDescription("1–31 May 2026 7 rows");
		expect(
			within(list).getByRole("button", { name: "March Push" }),
		).toHaveAccessibleDescription("1–31 Mar 2026 1 row");
	});

	it("states under each poster the lines it leaves out", () => {
		const { dialog } = setup();
		for (const preset of PRESETS) {
			const press = within(dialog).getByRole("button", { name: preset.title });
			const row = rowOf(press);
			expect(row.getByText("Not on this preset:")).toBeInTheDocument();
			for (const line of preset.leftOut)
				expect(row.getByText(line)).toBeInTheDocument();
			expect(press).toHaveAccessibleDescription(
				`${preset.description} ${preset.rows.length} rows Not on this preset: ${preset.leftOut.join(" ")}`,
			);
		}
	});

	it("lists only the posters on a fresh deployment", () => {
		const { dialog } = setup({ presets: { ...presets, earlier: [] } });
		const list = choicesIn(
			within(dialog).getByRole("region", { name: "Start from existing" }),
		);
		expect(
			within(list)
				.getAllByRole("button")
				.map((press) => press.textContent),
		).toEqual(PRESETS.map((preset) => preset.title));
		expect(
			within(dialog).getByRole("button", { name: "Start from scratch" }),
		).toBeInTheDocument();
	});

	it("never says APE, on the chooser or on any poster", async () => {
		const { user, dialog } = setup();
		expect(document.body.textContent).not.toMatch(/\bAPE\b/);
		for (const preset of PRESETS) {
			await user.click(
				within(dialog).getByRole("button", { name: preset.title }),
			);
			expect(document.body.textContent).not.toMatch(/\bAPE\b/);
			await user.click(within(dialog).getByRole("button", { name: "Back" }));
		}
	});
});

describe("NewChallengeDialog, starting from a source", () => {
	it("starts a poster under its own title and the dates picked", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "Reward Yourself" }),
		);
		expect(within(dialog).getByLabelText("Title")).toHaveValue(
			"Reward Yourself",
		);
		expect(within(dialog).getByLabelText("Title")).toHaveFocus();
		await dateAndStart(user, dialog, ["2026-06-01", "2026-06-07"]);
		expect(props.onStartFrom).toHaveBeenCalledWith({
			source: { preset: "reward-yourself" },
			title: "Reward Yourself",
			startDate: "2026-06-01",
			endDate: "2026-06-07",
		});
		expect(props.onCreate).not.toHaveBeenCalled();
	});

	it("draws the dates as a calendar in the dialog, with nothing to open", async () => {
		const { user, dialog } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "Reward Yourself" }),
		);
		const dates = within(dialog).getByRole("group", {
			name: "How long does this challenge run?",
		});
		expect(within(dates).getByRole("grid")).toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { expanded: false }),
		).not.toBeInTheDocument();
		expect(within(dates).getByText("Pick the first day")).toBeInTheDocument();
	});

	it("orders two days pressed latest first", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "Reward Yourself" }),
		);
		await dateAndStart(user, dialog, ["2026-06-07", "2026-06-01"]);
		expect(props.onStartFrom).toHaveBeenCalledWith(
			expect.objectContaining({
				startDate: "2026-06-01",
				endDate: "2026-06-07",
			}),
		);
	});

	it("creates from scratch with a one-day range pressed twice", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "Start from scratch" }),
		);
		expect(
			within(dialog).getByRole("group", {
				name: "How long does this challenge run?",
			}),
		).toBeInTheDocument();
		await user.type(within(dialog).getByLabelText("Title"), "Launch day");
		await pickRange(user, "2026-06-05", "2026-06-05");
		await user.click(
			within(dialog).getByRole("button", { name: "Create challenge" }),
		);
		expect(props.onCreate).toHaveBeenCalledWith({
			title: "Launch day",
			startDate: "2026-06-05",
			endDate: "2026-06-05",
		});
	});

	it("refuses a create while a new range is half picked, and never sends the range it replaced", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "Start from scratch" }),
		);
		await user.type(within(dialog).getByLabelText("Title"), "Launch week");
		await pickRange(user, "2026-06-05", "2026-06-10");
		await pressDay(user, "2026-06-20");
		await user.click(
			within(dialog).getByRole("button", { name: "Create challenge" }),
		);

		expect(props.onCreate).not.toHaveBeenCalled();
		const dates = within(dialog).getByRole("group", {
			name: "How long does this challenge run?",
		});
		expect(dates).toHaveAccessibleDescription("Pick the last day");
		expect(dates.querySelector('[role="grid"]')).toContainElement(
			document.activeElement as HTMLElement,
		);

		await pressDay(user, "2026-06-25");
		await user.click(
			within(dialog).getByRole("button", { name: "Create challenge" }),
		);
		expect(props.onCreate).toHaveBeenCalledExactlyOnceWith({
			title: "Launch week",
			startDate: "2026-06-20",
			endDate: "2026-06-25",
		});
	});

	it("copies one of the unit's own by its id, under the title typed", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "May Sprint" }),
		);
		const title = within(dialog).getByLabelText("Title");
		await user.clear(title);
		await user.type(title, "June Sprint");
		await dateAndStart(user, dialog, ["2026-06-01", "2026-06-30"]);
		expect(props.onStartFrom).toHaveBeenCalledWith({
			source: { challengeId: "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b" },
			title: "June Sprint",
			startDate: "2026-06-01",
			endDate: "2026-06-30",
		});
	});

	it("names the poster lines the unit deleted before it starts", async () => {
		const [runningMan, ...rest] = presets.posters;
		if (!runningMan) throw new Error("expected running man");
		const { user, dialog } = setup({
			presets: {
				...presets,
				posters: [
					{
						...runningMan,
						rows: runningMan.rows.map((row) =>
							row.name === "FB story" || row.name === "Attend trainings"
								? { ...row, missing: "unknown_activity" as const }
								: row,
						),
					},
					...rest,
				],
			},
		});
		await user.click(
			within(dialog).getByRole("button", { name: "April Running Man" }),
		);
		expect(
			within(dialog).getByText(
				"These 2 poster lines won’t be copied: your unit deleted what they count.",
			),
		).toBeInTheDocument();
		expect(within(dialog).getByText("FB story")).toBeInTheDocument();
		expect(within(dialog).getByText("Attend trainings")).toBeInTheDocument();
	});

	it("names each skipped line after the start, with the way to its composer", async () => {
		const { user, dialog } = setup({
			onStartFrom: vi.fn(async () => ({
				...landed,
				skipped: [
					{ name: "FB story", reason: "unknown_variant" as const },
					{ name: "Attend trainings", reason: "unknown_activity" as const },
				],
			})),
		});
		await user.click(
			within(dialog).getByRole("button", { name: "April Running Man" }),
		);
		await dateAndStart(user, dialog, ["2026-06-01", "2026-06-15"]);
		expect(
			await within(dialog).findByText(
				/^“April Running Man” is started without 2 poster lines, because your unit deleted what they count:$/,
			),
		).toBeInTheDocument();
		expect(
			within(dialog).getByText(
				"FB story: a detail it names is gone from its activity",
			),
		).toBeInTheDocument();
		expect(
			within(dialog).getByText("Attend trainings: its activity is gone"),
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("link", { name: "Edit challenge" }),
		).toHaveAttribute("href", `/challenges/${landed.id}/compose`);
	});

	it("draws each field's refusal on its own field", async () => {
		const { user, dialog, props } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "March Push" }),
		);
		await user.clear(within(dialog).getByLabelText("Title"));
		await user.click(
			within(dialog).getByRole("button", { name: "Start challenge" }),
		);
		expect(within(dialog).getByLabelText("Title")).toHaveAccessibleDescription(
			"Enter a title",
		);
		// both ends refuse alike; the one field says it once
		const dates = within(dialog).getByRole("group", {
			name: "How long does this challenge run?",
		});
		expect(dates).toHaveAccessibleDescription("Pick a date");
		expect(within(dialog).getAllByText("Pick a date")).toHaveLength(1);
		expect(within(dialog).getByLabelText("Title")).toHaveFocus();
		expect(props.onStartFrom).not.toHaveBeenCalled();

		await user.type(within(dialog).getByLabelText("Title"), "April Push");
		await dateAndStart(user, dialog, ["2026-04-01", "2026-04-30"]);
		expect(dates).not.toHaveAccessibleDescription("Pick a date");
		expect(props.onStartFrom).toHaveBeenCalledOnce();
	});

	it("holds the start while it is in flight, so a double press starts one", async () => {
		let settle: (outcome: CreateChallengeFromResult) => void = () => {};
		const onStartFrom = vi.fn(
			() =>
				new Promise<CreateChallengeFromResult>((resolve) => {
					settle = resolve;
				}),
		);
		const { user, dialog } = setup({ onStartFrom });
		await user.click(
			within(dialog).getByRole("button", { name: "Reward Yourself" }),
		);
		await dateAndStart(user, dialog, ["2026-06-01", "2026-06-07"]);
		const press = within(dialog).getByRole("button", { name: "Starting…" });
		expect(press).toHaveAttribute("aria-disabled", "true");
		expect(press).toHaveAttribute("aria-busy", "true");
		await user.click(press);
		expect(onStartFrom).toHaveBeenCalledTimes(1);
		settle({ ok: false, reason: "unknown_challenge" });
		expect(
			await within(dialog).findByText(
				"That challenge is gone. Go back and pick another.",
			),
		).toBeInTheDocument();
	});

	it("goes back to the choices with focus on the one picked", async () => {
		const { user, dialog } = setup();
		await user.click(
			within(dialog).getByRole("button", { name: "May Sprint" }),
		);
		await user.click(within(dialog).getByRole("button", { name: "Back" }));
		expect(
			within(dialog).getByRole("button", { name: "May Sprint" }),
		).toHaveFocus();
	});
});
