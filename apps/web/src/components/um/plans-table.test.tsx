// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PlanRow } from "@/plans/plans.server";
import { PlansTable, type PlansTableProps } from "./plans-table";

const plan = (over: Partial<PlanRow> & { napCode: string }): PlanRow => ({
	fullName: "PRULink Assurance Account Plus",
	shortName: null,
	type: null,
	currency: null,
	retiredAt: null,
	...over,
});

// the read's own order: the active plans, then the retired
const catalogue: PlanRow[] = [
	plan({
		napCode: "RLP",
		fullName: "PRULink Assurance Account Plus",
		shortName: "PAA+",
		type: "investment_linked",
		currency: "PHP",
	}),
	// what an import leaves behind until the um edits it
	plan({ napCode: "C20", fullName: "PRUHealth Prime" }),
	plan({
		napCode: "E05",
		fullName: "PRULink Elite Protector 5",
		shortName: "Elite 5",
		type: "investment_linked",
		currency: "PHP",
		retiredAt: "2026-03-31",
	}),
];

function mount(
	plans: PlanRow[] = catalogue,
	over: Partial<PlansTableProps> = {},
) {
	const props: PlansTableProps = {
		plans,
		onAddPlan: vi.fn(async () => {}),
		onSavePlan: vi.fn(async () => {}),
		onRetirePlan: vi.fn(async () => {}),
		onRestorePlan: vi.fn(async () => {}),
		onOpeningHandled: vi.fn(),
		...over,
	};
	const view = render(<PlansTable {...props} />);
	return {
		...props,
		refresh: (next: PlanRow[]) =>
			view.rerender(<PlansTable {...props} plans={next} />),
		/** the route handing over another product, or taking its own handover back with a null */
		handOver: (opening: PlansTableProps["opening"]) =>
			view.rerender(<PlansTable {...props} opening={opening} />),
	};
}

const cellsOf = (name: RegExp) =>
	within(screen.getByRole("row", { name }))
		.getAllByRole("cell")
		.map((cell) => cell.textContent);

describe("PlansTable", () => {
	it("draws an active plan across the six columns the canvas heads", () => {
		mount();
		expect(
			screen.getAllByRole("columnheader").map((head) => head.textContent),
		).toEqual([
			"Plan",
			"Product code",
			"Type",
			"Currency",
			"Status",
			"Actions",
		]);
		expect(cellsOf(/PAA\+/)).toEqual([
			"PRULink Assurance Account PlusPAA+",
			"RLP",
			"Investment-linked",
			"PHP",
			"Active",
			"Edit",
		]);
	});

	it("leaves out what the import never filled in", () => {
		mount();
		expect(cellsOf(/C20/)).toEqual([
			"PRUHealth Prime",
			"C20",
			"",
			"",
			"Active",
			"Edit",
		]);
		expect(screen.queryByText("null")).not.toBeInTheDocument();
	});

	it("keeps a retired plan on the table, offering a Restore", () => {
		mount();
		expect(cellsOf(/E05/)).toEqual([
			"PRULink Elite Protector 5Elite 5",
			"E05",
			"Investment-linked",
			"PHP",
			"Retired",
			"Restore",
		]);
	});

	it("restores a retired plan on the press, with nothing to confirm", async () => {
		const user = userEvent.setup();
		const { onRestorePlan } = mount();
		await user.click(
			screen.getByRole("button", {
				name: "Restore PRULink Elite Protector 5",
			}),
		);
		expect(onRestorePlan).toHaveBeenCalledExactlyOnceWith("E05");
	});

	it("says on the row when the restore is refused", async () => {
		const user = userEvent.setup();
		mount(catalogue, {
			onRestorePlan: async () => {
				throw new Error("No plan is held under product code E05");
			},
		});
		await user.click(
			screen.getByRole("button", {
				name: "Restore PRULink Elite Protector 5",
			}),
		);
		const row = screen.getByRole("row", { name: /E05/ });
		expect(
			await within(row).findByText("No plan is held under product code E05"),
		).toBeVisible();
	});

	it("opens an empty dialog with an editable code on Add a plan", async () => {
		const user = userEvent.setup();
		mount();
		await user.click(screen.getByRole("button", { name: "Add a plan" }));

		const dialog = await screen.findByRole("dialog", { name: "Add a plan" });
		expect(within(dialog).getByLabelText("Plan name")).toHaveValue("");
		expect(within(dialog).getByLabelText("Product code")).not.toHaveAttribute(
			"readonly",
		);
	});

	it("hands focus back to the press that opened the dialog", async () => {
		const user = userEvent.setup();
		mount();
		const edit = screen.getByRole("button", {
			name: "Edit PRULink Assurance Account Plus",
		});
		await user.click(edit);
		await screen.findByRole("dialog", { name: "Edit plan" });
		await user.keyboard("{Escape}");
		expect(edit).toHaveFocus();
	});

	it("opens a filled dialog with the code held fast on Edit", async () => {
		const user = userEvent.setup();
		mount();
		await user.click(
			screen.getByRole("button", {
				name: "Edit PRULink Assurance Account Plus",
			}),
		);

		const dialog = await screen.findByRole("dialog", { name: "Edit plan" });
		expect(within(dialog).getByLabelText("Plan name")).toHaveValue(
			"PRULink Assurance Account Plus",
		);
		const code = within(dialog).getByLabelText("Product code");
		expect(code).toHaveValue("RLP");
		expect(code).toHaveAttribute("readonly");
	});

	it("saves an edit under the plan's own code, which is not among the values", async () => {
		const user = userEvent.setup();
		const { onSavePlan } = mount();
		await user.click(
			screen.getByRole("button", {
				name: "Edit PRULink Assurance Account Plus",
			}),
		);
		await user.clear(await screen.findByLabelText("Name in lists"));
		await user.type(screen.getByLabelText("Name in lists"), "PAA Plus");
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(onSavePlan).toHaveBeenCalledExactlyOnceWith("RLP", {
			fullName: "PRULink Assurance Account Plus",
			shortName: "PAA Plus",
			type: "investment_linked",
			currency: "PHP",
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("adds a plan through the same dialog", async () => {
		const user = userEvent.setup();
		const { onAddPlan } = mount();
		await user.click(screen.getByRole("button", { name: "Add a plan" }));
		await user.type(await screen.findByLabelText("Plan name"), "PRUTerm 20");
		await user.type(screen.getByLabelText("Product code"), "T20");
		await user.click(screen.getByRole("button", { name: "Add plan" }));

		expect(onAddPlan).toHaveBeenCalledExactlyOnceWith({
			fullName: "PRUTerm 20",
			shortName: null,
			napCode: "T20",
			type: null,
			currency: null,
		});
	});

	it("retires from inside the edit and closes it", async () => {
		const user = userEvent.setup();
		const { onRetirePlan, onOpeningHandled } = mount();
		await user.click(
			screen.getByRole("button", {
				name: "Edit PRULink Assurance Account Plus",
			}),
		);
		await user.click(
			await screen.findByRole("button", { name: "Retire this plan" }),
		);

		expect(onRetirePlan).toHaveBeenCalledExactlyOnceWith("RLP");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		// she opened this one herself; there is no handover for the route to clear
		expect(onOpeningHandled).not.toHaveBeenCalled();
	});

	it("returns focus to Add a plan after the first plan fills the empty catalogue", async () => {
		const user = userEvent.setup();
		let saved: () => void = () => {};
		const pending = new Promise<void>((resolve) => {
			saved = resolve;
		});
		const { onAddPlan, refresh } = mount([], {
			onAddPlan: vi.fn(() => pending),
		});
		expect(screen.getByText("No plans yet")).toBeVisible();
		expect(screen.getByText(/add one by hand/)).toBeVisible();
		expect(screen.queryByRole("table")).not.toBeInTheDocument();

		await user.tab();
		await user.keyboard("{Enter}");
		await user.type(await screen.findByLabelText("Plan name"), "PRUTerm 20");
		await user.type(screen.getByLabelText("Product code"), "T20");
		await user.click(screen.getByRole("button", { name: "Add plan" }));

		expect(onAddPlan).toHaveBeenCalledExactlyOnceWith({
			fullName: "PRUTerm 20",
			shortName: null,
			napCode: "T20",
			type: null,
			currency: null,
		});
		refresh([plan({ fullName: "PRUTerm 20", napCode: "T20" })]);
		await act(async () => saved());
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add a plan" })).toHaveFocus();
	});
});

describe("PlansTable, arriving from Update's Add as plan", () => {
	// the carrier's own spelling, which is not the one the um settled on for the row she has
	const handover = {
		napCode: "RLP",
		fullName: "PRU LINK ASSURANCE ACCOUNT PLUS",
	};

	it("opens nothing when Update handed nothing over", () => {
		mount();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("opens the edit of a code the catalogue already holds", () => {
		mount(catalogue, { opening: handover });
		expect(
			screen.getByRole("dialog", { name: "Edit plan" }),
		).toBeInTheDocument();
		const code = screen.getByLabelText("Product code");
		expect(code).toHaveValue("RLP");
		expect(code).toHaveAttribute("readonly");
		// the row's own name stands: she is here to name the plan, not to be handed the carrier's
		expect(screen.getByLabelText("Plan name")).toHaveValue(
			"PRULink Assurance Account Plus",
		);
	});

	it("opens a prefilled add for a code no plan carries", () => {
		mount(catalogue, {
			opening: { napCode: "RLX", fullName: "PRULink Elite Protector 20" },
		});
		expect(
			screen.getByRole("dialog", { name: "Add a plan" }),
		).toBeInTheDocument();
		const code = screen.getByLabelText("Product code");
		expect(code).toHaveValue("RLX");
		expect(code).not.toHaveAttribute("readonly");
		expect(screen.getByLabelText("Plan name")).toHaveValue(
			"PRULink Elite Protector 20",
		);
	});

	it("offers no retire where the handover named a plan already retired", () => {
		mount(catalogue, {
			opening: { napCode: "E05", fullName: "PRULink Elite Protector 5" },
		});
		expect(
			screen.getByRole("dialog", { name: "Edit plan" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Retire this plan" }),
		).not.toBeInTheDocument();
	});

	it("reports the handover back once when she backs out of it", async () => {
		const user = userEvent.setup();
		const { onOpeningHandled } = mount(catalogue, { opening: handover });
		await user.click(screen.getByRole("button", { name: "Cancel" }));

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(onOpeningHandled).toHaveBeenCalledOnce();
	});

	it("reports the handover back once when she saves through it", async () => {
		const user = userEvent.setup();
		const { onOpeningHandled, onSavePlan } = mount(catalogue, {
			opening: handover,
		});
		await user.type(screen.getByLabelText("Name in lists"), "!");
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(onSavePlan).toHaveBeenCalledOnce();
		expect(onOpeningHandled).toHaveBeenCalledOnce();
	});

	it("opens again when she comes back with another product", async () => {
		const user = userEvent.setup();
		const { handOver, onOpeningHandled } = mount(catalogue, {
			opening: handover,
		});
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onOpeningHandled).toHaveBeenCalledOnce();

		// the route clears the param it was told about, then she walks back and returns
		handOver(null);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		handOver({ napCode: "RLX", fullName: "PRULink Elite Protector 20" });

		expect(
			within(screen.getByRole("dialog", { name: "Add a plan" })).getByLabelText(
				"Product code",
			),
		).toHaveValue("RLX");
	});
});
