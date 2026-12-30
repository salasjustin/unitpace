// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SignInForm, type SignInFormProps } from "./sign-in-form";

function renderForm(overrides: Partial<SignInFormProps> = {}) {
	const props: SignInFormProps = {
		providers: { google: true },
		error: null,
		onSocial: vi.fn(async () => {}),
		onSendCode: vi.fn(async () => {}),
		...overrides,
	};
	render(<SignInForm {...props} />);
	return props;
}

describe("SignInForm", () => {
	it("shows a button for a configured provider", () => {
		renderForm();
		expect(
			screen.getByRole("button", { name: "Continue with Google" }),
		).toBeInTheDocument();
	});

	it("shows no button for a provider that isn't configured", () => {
		renderForm({ providers: { google: false } });
		expect(
			screen.queryByRole("button", { name: "Continue with Google" }),
		).not.toBeInTheDocument();
	});

	it("refuses an empty email on submit and focuses the field", async () => {
		const user = userEvent.setup();
		const { onSendCode } = renderForm();
		await user.click(
			screen.getByRole("button", { name: "Email me a sign-in link" }),
		);
		const email = screen.getByLabelText("Email");
		expect(await screen.findByText("Enter an email address.")).toBeVisible();
		expect(email).toHaveFocus();
		expect(email).toHaveAttribute("aria-invalid", "true");
		expect(onSendCode).not.toHaveBeenCalled();
	});

	it("sends the trimmed email once, holding the button while pending", async () => {
		const user = userEvent.setup();
		let finish = () => {};
		const onSendCode = vi.fn(
			() => new Promise<void>((resolve) => (finish = resolve)),
		);
		renderForm({ onSendCode });
		await user.type(screen.getByLabelText("Email"), "  despino@example.com ");
		await user.click(
			screen.getByRole("button", { name: "Email me a sign-in link" }),
		);
		const pending = await screen.findByRole("button", { name: "Sending…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onSendCode).toHaveBeenCalledTimes(1);
		expect(onSendCode).toHaveBeenCalledWith("despino@example.com");
		finish();
		expect(
			await screen.findByRole("button", { name: "Email me a sign-in link" }),
		).not.toHaveAttribute("aria-disabled", "true");
	});

	it("renders the refusal it is given", () => {
		renderForm({ error: "That code is wrong." });
		expect(screen.getByRole("alert")).toHaveTextContent("That code is wrong.");
	});
});
