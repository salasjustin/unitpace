// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
	EditTargetsDialog,
	type EditTargetsDialogProps,
} from "./edit-targets-dialog";

function mount(overrides: Partial<EditTargetsDialogProps> = {}) {
	const props: EditTargetsDialogProps = {
		open: true,
		onOpenChange: vi.fn(),
		targets: { teamMonthly: 600_000, perAgentMonthly: 100_000 },
		onSave: vi.fn(async () => ({ ok: true }) as const),
		trigger: <button type="button">Edit targets</button>,
		...overrides,
	};
	render(<EditTargetsDialog {...props} />);
	return props;
}

const team = () => screen.getByLabelText("Team monthly target");
const perAgent = () => screen.getByLabelText("Per-agent monthly target");
const save = () => screen.getByRole("button", { name: "Save targets" });

describe("EditTargetsDialog", () => {
	it("opens on the targets in force and says when they take effect", () => {
		mount();
		expect(
			screen.getByRole("dialog", { name: "Edit targets" }),
		).toBeInTheDocument();
		expect(team()).toHaveValue("600000");
		expect(perAgent()).toHaveValue("100000");
		expect(
			screen.getByText(
				"Applies from this month on. Past months keep the target they had.",
			),
		).toBeVisible();
	});

	it("refuses an empty box and a zero, each at its own field", async () => {
		const user = userEvent.setup();
		const { onSave, onOpenChange } = mount();
		await user.clear(team());
		await user.clear(perAgent());
		await user.type(perAgent(), "0");
		await user.click(save());

		expect(team()).toHaveAccessibleDescription("Required");
		expect(team()).toHaveAttribute("aria-invalid", "true");
		expect(perAgent()).toHaveAccessibleDescription("Enter an amount above ₱0");
		expect(onSave).not.toHaveBeenCalled();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("saves the pair as whole pesos and closes itself", async () => {
		const user = userEvent.setup();
		const { onSave, onOpenChange } = mount();
		await user.clear(team());
		// the separators she reads the figure with are hers to type, and are not part of the number
		await user.type(team(), "750,000");
		await user.click(save());

		expect(onSave).toHaveBeenCalledExactlyOnceWith({
			teamMonthly: 750_000,
			perAgentMonthly: 100_000,
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("holds the dialog open and says so when the save is refused", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = mount({
			onSave: vi.fn(async () => ({ ok: false, reason: "forbidden" }) as const),
		});
		await user.clear(team());
		await user.type(team(), "750000");
		await user.click(save());

		expect(save()).toHaveAccessibleDescription(
			"You can't change the unit's targets.",
		);
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("does nothing on a press with nothing edited", async () => {
		const user = userEvent.setup();
		const { onSave } = mount();
		await user.click(save());
		expect(onSave).not.toHaveBeenCalled();
	});
});
