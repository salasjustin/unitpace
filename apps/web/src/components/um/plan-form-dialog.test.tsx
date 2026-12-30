// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanRow } from "@/plans/plans.server";
import { PlanFormDialog, type PlanFormDialogProps } from "./plan-form-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const elite: PlanRow = {
	napCode: "E10",
	fullName: "PRULink Elite Protector 10",
	shortName: "Elite 10",
	type: "investment_linked",
	currency: "PHP",
	retiredAt: null,
};

function renderDialog(overrides: Partial<PlanFormDialogProps> = {}) {
	const props: PlanFormDialogProps = {
		open: true,
		onOpenChange: vi.fn(),
		plan: null,
		onSave: vi.fn(async () => {}),
		...overrides,
	};
	render(<PlanFormDialog {...props} />);
	return props;
}

const add = () => screen.getByRole("button", { name: "Add plan" });
const save = () => screen.getByRole("button", { name: "Save" });

async function fillNewPlan(user: ReturnType<typeof userEvent.setup>) {
	await user.type(
		screen.getByLabelText("Plan name"),
		"PRULink Elite Protector 20",
	);
	await user.type(screen.getByLabelText("Name in lists"), "Elite 20");
	await user.type(screen.getByLabelText("Product code"), "RLX");
}

describe("PlanFormDialog, adding", () => {
	it("opens empty, with the product code editable", () => {
		renderDialog();
		expect(
			screen.getByRole("dialog", { name: "Add a plan" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Plan name")).toHaveValue("");
		expect(screen.getByLabelText("Product code")).not.toHaveAttribute(
			"readonly",
		);
		expect(screen.getByRole("combobox", { name: "Type" })).toHaveTextContent(
			"Choose a type",
		);
	});

	it("adds the plan with the optional three she filled in", async () => {
		const user = userEvent.setup();
		const { onSave, onOpenChange } = renderDialog();
		await fillNewPlan(user);
		await user.click(screen.getByRole("combobox", { name: "Type" }));
		await user.click(
			await screen.findByRole("option", { name: "Investment-linked" }),
		);
		await user.click(screen.getByRole("radio", { name: "USD" }));
		await user.click(add());

		expect(onSave).toHaveBeenCalledExactlyOnceWith({
			fullName: "PRULink Elite Protector 20",
			shortName: "Elite 20",
			napCode: "RLX",
			type: "investment_linked",
			currency: "USD",
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"“PRULink Elite Protector 20” added.",
		);
	});

	it("stores nothing for the three boxes she left alone", async () => {
		const user = userEvent.setup();
		const { onSave } = renderDialog();
		await user.type(screen.getByLabelText("Plan name"), "PRUTerm 20");
		await user.type(screen.getByLabelText("Product code"), "T20");
		await user.click(add());

		expect(onSave).toHaveBeenCalledExactlyOnceWith({
			fullName: "PRUTerm 20",
			shortName: null,
			napCode: "T20",
			type: null,
			currency: null,
		});
	});

	it("marks nothing until the first press, then names the boxes it needs", async () => {
		const user = userEvent.setup();
		const { onSave } = renderDialog();
		expect(screen.queryByText("Enter the plan's name")).not.toBeInTheDocument();

		await user.type(screen.getByLabelText("Name in lists"), "Elite 20");
		await user.click(add());

		expect(await screen.findByText("Enter the plan's name")).toBeVisible();
		expect(screen.getByText("Enter the product code")).toBeVisible();
		expect(onSave).not.toHaveBeenCalled();
	});

	it("keeps every typed value and says why when the add is refused", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({
			onSave: async () => {
				throw new Error("Product code RLX is already in the catalogue");
			},
		});
		await fillNewPlan(user);
		await user.click(add());

		expect(
			await screen.findByText("Product code RLX is already in the catalogue"),
		).toBeVisible();
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(toasted).not.toHaveBeenCalled();
		expect(screen.getByLabelText("Plan name")).toHaveValue(
			"PRULink Elite Protector 20",
		);
		expect(screen.getByLabelText("Product code")).toHaveValue("RLX");
	});

	it("holds the press while the add is still in flight", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn(() => new Promise<never>(() => {}));
		renderDialog({ onSave });
		await fillNewPlan(user);
		await user.click(add());

		const pending = await screen.findByRole("button", { name: "Adding…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onSave).toHaveBeenCalledOnce();
	});

	it("offers no retire on a plan that does not exist yet", () => {
		renderDialog();
		expect(
			screen.queryByRole("button", { name: "Retire this plan" }),
		).not.toBeInTheDocument();
	});
});

describe("PlanFormDialog, editing", () => {
	it("opens filled in, with the product code shown and not editable", () => {
		renderDialog({ plan: elite });
		expect(
			screen.getByRole("dialog", { name: "Edit plan" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Plan name")).toHaveValue(
			"PRULink Elite Protector 10",
		);
		expect(screen.getByLabelText("Name in lists")).toHaveValue("Elite 10");
		const code = screen.getByLabelText("Product code");
		expect(code).toHaveValue("E10");
		expect(code).toHaveAttribute("readonly");
		expect(screen.getByRole("combobox", { name: "Type" })).toHaveTextContent(
			"Investment-linked",
		);
		expect(screen.getByRole("radio", { name: "PHP" })).toBeChecked();
	});

	it("saves the edit under the code it opened on", async () => {
		const user = userEvent.setup();
		const { onSave, onOpenChange } = renderDialog({ plan: elite });
		await user.clear(screen.getByLabelText("Name in lists"));
		await user.type(screen.getByLabelText("Name in lists"), "Elite 10yr");
		await user.click(save());

		expect(onSave).toHaveBeenCalledExactlyOnceWith({
			fullName: "PRULink Elite Protector 10",
			shortName: "Elite 10yr",
			napCode: "E10",
			type: "investment_linked",
			currency: "PHP",
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(toasted).not.toHaveBeenCalled();
	});

	it("reads a cleared box as nothing stored", async () => {
		const user = userEvent.setup();
		const { onSave } = renderDialog({ plan: elite });
		await user.clear(screen.getByLabelText("Name in lists"));
		await user.click(save());

		expect(onSave).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ shortName: null }),
		);
	});

	it("holds the save until something has actually changed", async () => {
		const user = userEvent.setup();
		const { onSave } = renderDialog({ plan: elite });
		expect(save()).toHaveAttribute("aria-disabled", "true");
		await user.click(save());
		expect(onSave).not.toHaveBeenCalled();
	});

	it("retires through its own control, not through the save", async () => {
		const user = userEvent.setup();
		const onRetire = vi.fn();
		const { onSave } = renderDialog({ plan: elite, onRetire });
		const retire = screen.getByRole("button", { name: "Retire this plan" });
		expect(retire).toHaveAttribute("data-variant", "destructive");
		await user.click(retire);
		expect(onRetire).toHaveBeenCalledOnce();
		expect(onSave).not.toHaveBeenCalled();
	});
});
