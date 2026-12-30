// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { type CloseOutcome, CloseSeatButton } from "./close-seat-dialog";

const CLOSE = "Close the seat";

const dialog = () => screen.getByRole("dialog");
const inDialog = (name: string) =>
	within(dialog()).getByRole("button", { name });

/** the trigger is unambiguous only while the dialog is shut, which is the one time it is pressed */
async function open(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: CLOSE }));
	return dialog();
}

function renderButton(onClose: () => Promise<CloseOutcome>) {
	render(<CloseSeatButton agentName="Remedios Cabral" onClose={onClose} />);
	return userEvent.setup();
}

describe("CloseSeatButton", () => {
	it("asks before it writes, naming the agent and what the press costs", async () => {
		const onClose = vi.fn(async (): Promise<CloseOutcome> => ({ ok: true }));
		const user = renderButton(onClose);

		await open(user);
		expect(inDialog(CLOSE)).toHaveAttribute("data-variant", "destructive");

		expect(
			within(dialog()).getByText(
				"Remedios Cabral loses their sign-in the moment you close it.",
			),
		).toBeVisible();
		expect(
			within(dialog()).getByText("They are signed out everywhere, right away."),
		).toBeVisible();
		expect(
			within(dialog()).getByText("No screen here reopens a closed seat."),
		).toBeVisible();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("opens on the way out, and marks the press that ends the seat", async () => {
		const user = renderButton(async () => ({ ok: true }));
		await open(user);

		expect(inDialog("Cancel")).toHaveFocus();
		expect(inDialog(CLOSE)).toHaveAttribute("data-variant", "destructive");
	});

	it("leaves the seat alone on Cancel", async () => {
		const onClose = vi.fn(async (): Promise<CloseOutcome> => ({ ok: true }));
		const user = renderButton(onClose);
		await open(user);
		await user.click(inDialog("Cancel"));

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(onClose).not.toHaveBeenCalled();
	});

	it("closes the seat once, and the dialog with it", async () => {
		const onClose = vi.fn(async (): Promise<CloseOutcome> => ({ ok: true }));
		const user = renderButton(onClose);
		await open(user);
		await user.click(inDialog(CLOSE));

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("holds the press while the write is in flight, and writes once", async () => {
		let finish = (_: CloseOutcome) => {};
		const onClose = vi.fn(
			() => new Promise<CloseOutcome>((resolve) => (finish = resolve)),
		);
		const user = renderButton(onClose);
		await open(user);
		await user.click(inDialog(CLOSE));

		const pending = inDialog("Closing…");
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onClose).toHaveBeenCalledTimes(1);

		finish({ ok: true });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});

describe("a close the write turns down", () => {
	it("says a seat that is already closed has nothing left to end", async () => {
		const user = renderButton(async (): Promise<CloseOutcome> => ({
			ok: false,
			reason: "not_found",
		}));
		await open(user);
		await user.click(inDialog(CLOSE));

		expect(
			await within(dialog()).findByText("That seat is already closed."),
		).toBeVisible();
		expect(inDialog(CLOSE)).toHaveAccessibleDescription(
			"That seat is already closed.",
		);
	});

	it("says a role above the signed-in seat is not theirs to end", async () => {
		const user = renderButton(async (): Promise<CloseOutcome> => ({
			ok: false,
			reason: "forbidden",
		}));
		await open(user);
		await user.click(inDialog(CLOSE));

		expect(
			await within(dialog()).findByText(
				"Their role is above what your own seat can manage.",
			),
		).toBeVisible();
		expect(dialog()).toBeVisible();
	});

	it("falls back to try again when the write never answers", async () => {
		const user = renderButton(async () => {
			throw new Error("offline");
		});
		await open(user);
		await user.click(inDialog(CLOSE));

		expect(
			await within(dialog()).findByText("The seat didn't close. Try again."),
		).toBeVisible();
		expect(inDialog(CLOSE)).toBeVisible();
	});
});
