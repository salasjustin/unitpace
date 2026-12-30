// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ResendInviteButton, type ResendOutcome } from "./resend-invite-button";

describe("ResendInviteButton", () => {
	it("reports sending then sent on itself, once per press", async () => {
		const user = userEvent.setup();
		let finish = (_: ResendOutcome) => {};
		const onResend = vi.fn(
			() => new Promise<ResendOutcome>((resolve) => (finish = resolve)),
		);
		render(<ResendInviteButton onResend={onResend} />);
		await user.click(screen.getByRole("button", { name: "Resend invite" }));
		const pending = screen.getByRole("button", { name: "Sending…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onResend).toHaveBeenCalledTimes(1);
		finish({ ok: true });
		expect(
			await screen.findByRole("button", { name: "Invite sent" }),
		).toBeInTheDocument();
	});

	it("describes the button with the refusal", async () => {
		const user = userEvent.setup();
		render(
			<ResendInviteButton
				onResend={async () => ({ ok: false, reason: "not_invited" })}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Resend invite" }));
		expect(
			await screen.findByRole("button", { name: "Resend invite" }),
		).toHaveAccessibleDescription("This seat has no open invite to resend.");
	});
});
