// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmailCodeForm, type EmailCodeFormProps } from "./email-code-form";

function renderForm(overrides: Partial<EmailCodeFormProps> = {}) {
	const props: EmailCodeFormProps = {
		email: "despino@example.com",
		error: null,
		onSignIn: vi.fn(async () => {}),
		onSendNewCode: vi.fn(async () => true),
		...overrides,
	};
	render(<EmailCodeForm {...props} />);
	return props;
}

describe("EmailCodeForm", () => {
	it("waits for a tap before spending a code from the link", async () => {
		const user = userEvent.setup();
		const { onSignIn } = renderForm({ code: "482 913" });
		expect(screen.getByLabelText("Code")).toHaveValue("482 913");
		expect(onSignIn).not.toHaveBeenCalled();
		await user.click(screen.getByRole("button", { name: "Sign in with code" }));
		expect(onSignIn).toHaveBeenCalledWith({
			email: "despino@example.com",
			code: "482913",
		});
	});

	it("refuses an empty code and focuses it", async () => {
		const user = userEvent.setup();
		const { onSignIn } = renderForm();
		await user.click(screen.getByRole("button", { name: "Sign in with code" }));
		expect(await screen.findByText("Enter the code.")).toBeVisible();
		expect(screen.getByLabelText("Code")).toHaveFocus();
		expect(onSignIn).not.toHaveBeenCalled();
	});

	it("asks for the email when the link carried none", async () => {
		const user = userEvent.setup();
		const { onSendNewCode } = renderForm({ email: undefined });
		await user.click(screen.getByRole("button", { name: "Send a new code" }));
		expect(await screen.findByText("Enter an email address.")).toBeVisible();
		expect(screen.getByLabelText("Email")).toHaveFocus();
		expect(onSendNewCode).not.toHaveBeenCalled();
	});

	it("reports a new code on its own button and clears the dead one", async () => {
		const user = userEvent.setup();
		let finish = (_sent: boolean) => {};
		const onSendNewCode = vi.fn(
			() => new Promise<boolean>((resolve) => (finish = resolve)),
		);
		renderForm({ code: "482913", onSendNewCode });
		await user.click(screen.getByRole("button", { name: "Send a new code" }));
		const pending = screen.getByRole("button", { name: "Sending…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onSendNewCode).toHaveBeenCalledTimes(1);
		finish(true);
		expect(
			await screen.findByRole("button", { name: "New code sent" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Code")).toHaveValue("");
	});
});
