// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OccupationSweep as Sweep } from "@/activity/occupation-sweep.server";
import {
	OccupationSweepScreen,
	type OccupationSweepScreenProps,
} from "./occupation-sweep";

// the toast is asserted against the module: a Toaster mounted here would be a second one
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

// as the read hands it over: most clients first, ties folded — and nothing here re-sorts it
const swept: Sweep = {
	typed: [
		{ value: "Seaman", clientCount: 3 },
		{ value: "Pharmacist", clientCount: 1 },
	],
	list: [
		{ id: "seafarer", name: "Seafarer" },
		{ id: "doctor", name: "Doctor" },
	],
};

function mount(over: Partial<OccupationSweepScreenProps> = {}) {
	const props: OccupationSweepScreenProps = {
		sweep: swept,
		onAdd: vi.fn(
			async () => ({ ok: true, id: "new", movedClientCount: 3 }) as const,
		),
		onFold: vi.fn(async () => ({ ok: true, movedClientCount: 3 }) as const),
		onLeave: vi.fn(async () => ({ ok: true }) as const),
		...over,
	};
	render(<OccupationSweepScreen {...props} />);
	return { ...props, user: userEvent.setup() };
}

const press = (name: string) => screen.getByRole("button", { name });

const rows = () => {
	const list = screen.queryByRole("list", { name: "Occupations" });
	return list === null ? [] : within(list).getAllByRole("listitem");
};

// the toast mock is one module-level spy for the file, so a test asserting it stayed silent needs
// the calls the tests before it made cleared
beforeEach(() => {
	vi.clearAllMocks();
});

describe("OccupationSweepScreen, the heading", () => {
	it("is headed Custom data for a reader alone, with no crumb back to Activities", () => {
		mount();
		const [heading, ...more] = screen.getAllByRole("heading", { level: 1 });
		expect(more).toHaveLength(0);
		expect(heading).toHaveTextContent("Custom data");
		expect(heading).toHaveClass("sr-only");
		expect(screen.queryByRole("navigation")).toBeNull();
		expect(screen.queryByRole("link")).toBeNull();
	});
});

describe("OccupationSweepScreen, the rows", () => {
	it("renders each typed word with its client count, in the order the read gave", () => {
		mount();

		expect(rows().map((row) => row.textContent)).toEqual([
			expect.stringContaining("Seaman3 clients"),
			expect.stringContaining("Pharmacist1 client"),
		]);
	});

	it("names each row's presses by their visible label first, then the word they answer", () => {
		mount();
		const seaman = rows()[0] as HTMLElement;
		const named = (name: RegExp) =>
			within(seaman).getByRole("button", { name });

		expect(named(/^Add as option/)).toHaveAccessibleName(
			"Add as option: Seaman",
		);
		expect(named(/^Add as option/)).toHaveTextContent("Add as option");
		expect(named(/^Merge into/)).toHaveAccessibleName("Merge into…: Seaman");
		expect(named(/^Merge into/)).toHaveTextContent("Merge into…");
		expect(named(/^Keep as typed/)).toHaveAccessibleName(
			"Keep as typed: Seaman",
		);
		expect(press("Keep as typed: Seaman")).toHaveTextContent("Keep as typed");
		expect(press("Keep as typed: Seaman")).toHaveAttribute(
			"data-variant",
			"destructive",
		);
	});

	it("shows what she has not swept yet, and no row, when nothing was typed", () => {
		mount({ sweep: { typed: [], list: swept.list } });

		expect(
			screen.getByRole("heading", { level: 2, name: "Occupations" }),
		).toBeInTheDocument();
		expect(screen.getByText("Nothing typed under Other")).toBeInTheDocument();
		expect(rows()).toEqual([]);
	});
});

describe("OccupationSweepScreen, adding", () => {
	it("adds the row's own word and says how many clients moved", async () => {
		const { toast } = await import("sonner");
		const { onAdd, user } = mount();

		await user.click(press("Add as option: Pharmacist"));

		expect(onAdd).toHaveBeenCalledWith({ value: "Pharmacist" });
		expect(toast.success).toHaveBeenCalledWith(
			"3 clients now carry “Pharmacist”.",
		);
	});

	it("points a held name at the other press, naming the list's own spelling", async () => {
		const { user } = mount({
			onAdd: vi.fn(
				async () =>
					({
						ok: false,
						reason: "duplicate_name",
						held: { id: "seafarer", name: "Seafarer" },
					}) as const,
			),
		});

		await user.click(press("Add as option: Seaman"));

		expect(
			await screen.findByText(
				"“Seafarer” is already an occupation. Merge into it instead.",
			),
		).toBeInTheDocument();
	});

	it("reports a stale press at the press, and stale is what the two reasons say", async () => {
		const { user } = mount({
			onAdd: vi.fn(
				async () => ({ ok: false, reason: "value_not_typed" }) as const,
			),
		});

		await user.click(press("Add as option: Seaman"));
		const refusal = await screen.findByText("No client types that any more.");

		expect(press("Add as option: Seaman")).toHaveAttribute(
			"aria-describedby",
			refusal.id,
		);
	});

	it("reports a word already left off at the press that reached for it", async () => {
		const { user } = mount({
			onAdd: vi.fn(
				async () => ({ ok: false, reason: "value_dismissed" }) as const,
			),
		});

		await user.click(press("Add as option: Seaman"));

		expect(
			await screen.findByText("That one is already kept as typed."),
		).toBeInTheDocument();
	});
});

describe("OccupationSweepScreen, folding", () => {
	const chooseSeafarer = async (user: ReturnType<typeof userEvent.setup>) => {
		await user.click(press("Merge into…: Seaman"));
		await user.click(
			screen.getByRole("combobox", { name: "Where those clients go" }),
		);
		await user.click(await screen.findByRole("option", { name: "Seafarer" }));
	};

	it("offers the unit's list and folds into the one she picked", async () => {
		const { toast } = await import("sonner");
		const { onFold, user } = mount();

		await user.click(press("Merge into…: Seaman"));
		await user.click(
			screen.getByRole("combobox", { name: "Where those clients go" }),
		);
		expect(
			screen.getAllByRole("option").map((choice) => choice.textContent),
		).toEqual(["Seafarer", "Doctor"]);

		await user.click(await screen.findByRole("option", { name: "Seafarer" }));
		await user.click(press("Merge"));

		expect(onFold).toHaveBeenCalledWith({
			value: "Seaman",
			intoId: "seafarer",
		});
		expect(toast.success).toHaveBeenCalledWith(
			"3 clients now carry “Seafarer”.",
		);
	});

	it("holds the fold until she has picked somewhere for them to go", async () => {
		const { onFold, user } = mount();

		await user.click(press("Merge into…: Seaman"));
		await user.click(press("Merge"));

		expect(press("Merge")).toHaveAttribute("aria-disabled", "true");
		expect(onFold).not.toHaveBeenCalled();
	});

	it("draws a destination that has gone at the picker, and clears it on the next choice", async () => {
		const { user } = mount({
			onFold: vi.fn(
				async () => ({ ok: false, reason: "unknown_occupation" }) as const,
			),
		});

		await chooseSeafarer(user);
		await user.click(press("Merge"));
		const refusal = await screen.findByText(
			"That occupation is gone. Pick another.",
		);
		const picker = screen.getByRole("combobox", {
			name: "Where those clients go",
		});
		expect(picker).toHaveAttribute("aria-describedby", refusal.id);
		expect(picker).toHaveAttribute("aria-invalid", "true");

		await user.click(picker);
		await user.click(await screen.findByRole("option", { name: "Doctor" }));

		expect(
			screen.queryByText("That occupation is gone. Pick another."),
		).not.toBeInTheDocument();
	});

	it("draws every other reason beside the press, not at the picker", async () => {
		const { user } = mount({
			onFold: vi.fn(
				async () => ({ ok: false, reason: "value_dismissed" }) as const,
			),
		});

		await chooseSeafarer(user);
		await user.click(press("Merge"));
		const refusal = await screen.findByText(
			"That one is already kept as typed.",
		);

		expect(press("Merge")).toHaveAttribute("aria-describedby", refusal.id);
		expect(
			screen.getByRole("combobox", { name: "Where those clients go" }),
		).not.toHaveAttribute("aria-invalid");
	});
});

describe("OccupationSweepScreen, leaving", () => {
	it("confirms first, because nothing un-leaves a word", async () => {
		const { onLeave, user } = mount();

		await user.click(press("Keep as typed: Seaman"));
		expect(
			screen.getByRole("heading", { name: "Keep “Seaman” as typed?" }),
		).toBeInTheDocument();
		expect(
			screen.getByText("It won’t come back to this sweep."),
		).toBeInTheDocument();
		expect(onLeave).not.toHaveBeenCalled();

		await user.click(press("Keep as typed"));

		expect(onLeave).toHaveBeenCalledWith({ value: "Seaman" });
	});

	it("reports a stale leave inside the confirm that asked for it", async () => {
		const { user } = mount({
			onLeave: vi.fn(
				async () => ({ ok: false, reason: "value_not_typed" }) as const,
			),
		});

		await user.click(press("Keep as typed: Seaman"));
		await user.click(press("Keep as typed"));

		expect(
			await screen.findByText("No client types that any more."),
		).toBeInTheDocument();
	});

	it("says nothing on a leave that landed: the row going is the report", async () => {
		const { toast } = await import("sonner");
		const { user } = mount();

		await user.click(press("Keep as typed: Seaman"));
		await user.click(press("Keep as typed"));

		expect(toast.success).not.toHaveBeenCalled();
	});
});

/** the route's shape: a write that lands re-reads before it answers, so the row is gone by then */
function mountLive(typed: Sweep["typed"]) {
	const user = userEvent.setup();
	function Live() {
		const [sweep, setSweep] = useState<Sweep>({ ...swept, typed });
		const answer = async ({ value }: { value: string }) => {
			act(() =>
				setSweep((was) => ({
					...was,
					typed: was.typed.filter((row) => row.value !== value),
				})),
			);
			return { ok: true, id: "new", movedClientCount: 1 } as const;
		};
		return (
			<OccupationSweepScreen
				onAdd={answer}
				onFold={answer}
				onLeave={answer}
				sweep={sweep}
			/>
		);
	}
	render(<Live />);
	return user;
}

const threeRows: Sweep["typed"] = [
	{ value: "Seaman", clientCount: 3 },
	{ value: "Pharmacist", clientCount: 1 },
	{ value: "Welder", clientCount: 1 },
];

describe("OccupationSweepScreen, where focus goes", () => {
	it("hands focus back to the press that opened a dialog when it closes", async () => {
		const { user } = mount();

		await user.click(press("Merge into…: Seaman"));
		await user.keyboard("{Escape}");
		expect(press("Merge into…: Seaman")).toHaveFocus();

		await user.click(press("Keep as typed: Pharmacist"));
		await user.click(press("Cancel"));
		expect(press("Keep as typed: Pharmacist")).toHaveFocus();
	});

	it("moves to the next row's first press when an add takes its row away", async () => {
		const user = mountLive(threeRows);

		await user.click(press("Add as option: Pharmacist"));

		expect(
			await screen.findByRole("button", { name: "Add as option: Welder" }),
		).toHaveFocus();
	});

	it("moves to the row before when the answered row was last", async () => {
		const user = mountLive(threeRows);

		await user.click(press("Keep as typed: Welder"));
		await user.click(press("Keep as typed"));

		expect(
			await screen.findByRole("button", { name: "Add as option: Pharmacist" }),
		).toHaveFocus();
	});

	it("moves to the next row after a merge lands", async () => {
		const user = mountLive(threeRows);

		await user.click(press("Merge into…: Seaman"));
		await user.click(
			screen.getByRole("combobox", { name: "Where those clients go" }),
		);
		await user.click(await screen.findByRole("option", { name: "Seafarer" }));
		await user.click(press("Merge"));

		expect(
			await screen.findByRole("button", { name: "Add as option: Pharmacist" }),
		).toHaveFocus();
	});

	it("moves to the list's heading when the last row goes", async () => {
		const user = mountLive([{ value: "Seaman", clientCount: 3 }]);

		await user.click(press("Add as option: Seaman"));

		await screen.findByText("Nothing typed under Other");
		expect(
			screen.getByRole("heading", { level: 2, name: "Occupations" }),
		).toHaveFocus();
	});
});
