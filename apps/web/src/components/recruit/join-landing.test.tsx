// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
	JoinLanding,
	type JoinLandingProps,
	type JoinOutcome,
} from "./join-landing";

function mount(onSignUp: JoinLandingProps["onSignUp"] = vi.fn()) {
	render(
		<JoinLanding
			inviterName="Divina Grace Espino"
			onSignUp={onSignUp}
			unitName="North Unit"
		/>,
	);
	return onSignUp;
}

const answering = (outcome: JoinOutcome) => vi.fn(async () => outcome);

/** from the invitation to the form, and the fields filled as a visitor would */
async function fillForm(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Start" }));
	await user.type(screen.getByLabelText("Full name"), "Jun Dela Peña");
	await user.type(screen.getByLabelText("Email"), "Jun.DelaPena@Example.Test");
	await user.type(
		screen.getByLabelText(/^Facebook profile/),
		"facebook.com/jundp",
	);
}

const signUp = () => screen.getByRole("button", { name: "Sign up" });

/** anything that reads as a price or a ladder: an acceptance line of its own */
const MONEY = /fee|₱|payment|pay /i;

it("invites by name, with the unit and the inviter's first name, and one press", () => {
	mount();
	expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
		"Divina Grace Espino invited you to become a Pru Life UK agent",
	);
	expect(
		screen.getByText(
			"North Unit is Divina’s unit. Sign up with your name and email, and we’ll take you through it one step at a time.",
		),
	).toBeInTheDocument();
	expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
		"Start",
	]);
	expect(document.body).not.toHaveTextContent(MONEY);
});

it("starts the form on Start, focused on the first field, naming who invited them", async () => {
	const user = userEvent.setup();
	mount();

	await user.click(screen.getByRole("button", { name: "Start" }));

	expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
		"Sign up",
	);
	expect(
		screen.getByText("Invited by Divina Grace Espino"),
	).toBeInTheDocument();
	expect(screen.getByLabelText("Full name")).toHaveFocus();
	expect(
		screen.getByLabelText(/^Facebook profile/),
	).toHaveAccessibleDescription("The unit keeps recruits updated there.");
	// the link decides who invited them: the form never asks
	expect(screen.getAllByRole("textbox")).toHaveLength(3);
	expect(screen.queryByLabelText(/invited|agent|code/i)).toBeNull();
	expect(document.body).not.toHaveTextContent(MONEY);
});

it("refuses an empty form on submit without calling anyone", async () => {
	const user = userEvent.setup();
	const onSignUp = mount();
	await user.click(screen.getByRole("button", { name: "Start" }));

	await user.click(signUp());

	expect(screen.getByLabelText("Full name")).toHaveFocus();
	expect(screen.getByText("Enter your name.")).toBeInTheDocument();
	expect(screen.getByText("Enter an email address.")).toBeInTheDocument();
	expect(onSignUp).not.toHaveBeenCalled();
});

it("submits the three typed fields only, then says where the link went", async () => {
	const user = userEvent.setup();
	const onSignUp = mount(answering({ ok: true }));
	await fillForm(user);

	await user.click(signUp());

	expect(onSignUp).toHaveBeenCalledExactlyOnceWith({
		name: "Jun Dela Peña",
		email: "jun.delapena@example.test",
		facebook: "facebook.com/jundp",
	});
	const heading = screen.getByRole("heading", { level: 1 });
	expect(heading).toHaveTextContent("Check your email");
	expect(heading).toHaveFocus();
	expect(heading.nextElementSibling).toHaveTextContent(
		"We sent a link to jun.delapena@example.test. Open it to see your next step.",
	);
	expect(document.body).not.toHaveTextContent(MONEY);
});

it("sends an empty Facebook profile as none", async () => {
	const user = userEvent.setup();
	const onSignUp = mount(answering({ ok: true }));
	await user.click(screen.getByRole("button", { name: "Start" }));
	await user.type(screen.getByLabelText("Full name"), "Jun Dela Peña");
	await user.type(screen.getByLabelText("Email"), "jun@example.test");

	await user.click(signUp());

	expect(onSignUp).toHaveBeenCalledWith({
		name: "Jun Dela Peña",
		email: "jun@example.test",
		facebook: null,
	});
});

it("goes back to the form with every field kept when the email was wrong", async () => {
	const user = userEvent.setup();
	mount(answering({ ok: true }));
	await fillForm(user);
	await user.click(signUp());

	await user.click(
		screen.getByRole("button", { name: "Wrong email? Change it" }),
	);

	expect(screen.getByLabelText("Full name")).toHaveValue("Jun Dela Peña");
	expect(screen.getByLabelText("Email")).toHaveValue(
		"Jun.DelaPena@Example.Test",
	);
	expect(screen.getByLabelText("Email")).toHaveFocus();
	expect(screen.getByLabelText(/^Facebook profile/)).toHaveValue(
		"facebook.com/jundp",
	);
});

it("marks the email as taken, telling them the link went out again", async () => {
	const user = userEvent.setup();
	mount(answering({ ok: false, reason: "already_signed_up" }));
	await fillForm(user);

	await user.click(signUp());

	const email = screen.getByLabelText("Email");
	expect(email).toHaveFocus();
	expect(email).toHaveAccessibleDescription(
		"This email has already signed up. We’ve sent you the link to where you are again.",
	);
	expect(email).not.toHaveAttribute("aria-invalid");
	expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
		"Sign up",
	);
	expect(document.body).not.toHaveTextContent(MONEY);

	await user.clear(email);
	await user.type(email, "jun@example.test");
	expect(email).not.toHaveAccessibleDescription();
});

it.each([
	[
		"a link no seat carries now",
		answering({ ok: false, reason: "unknown_agent" }),
		"This link no longer works. Ask whoever sent it for a new one.",
	],
	[
		"a refused request",
		answering({ ok: false, reason: "unavailable" }),
		"Sign-up didn't work. Wait a minute and try again.",
	],
	[
		"a request that never arrived",
		vi.fn(async () => {
			throw new TypeError("Failed to fetch");
		}),
		"Sign-up didn't work. Try again.",
	],
])(
	"words %s for the whole form, keeping what was typed",
	async (_, onSignUp, sentence) => {
		const user = userEvent.setup();
		mount(onSignUp);
		await fillForm(user);

		await user.click(signUp());

		expect(screen.getByRole("alert")).toHaveTextContent(sentence);
		expect(screen.getByLabelText("Full name")).toHaveValue("Jun Dela Peña");
		expect(document.body).not.toHaveTextContent(MONEY);
	},
);

it("holds the press while the sign-up is on its way", async () => {
	const user = userEvent.setup();
	let answer: (outcome: JoinOutcome) => void = () => {};
	const onSignUp = vi.fn(
		() => new Promise<JoinOutcome>((resolve) => (answer = resolve)),
	);
	mount(onSignUp);
	await fillForm(user);

	await user.click(signUp());
	const pending = screen.getByRole("button", { name: "Signing up…" });
	expect(pending).toHaveAttribute("aria-disabled", "true");
	await user.click(pending);
	expect(onSignUp).toHaveBeenCalledOnce();

	answer({ ok: true });
	expect(
		await screen.findByRole("heading", { name: "Check your email" }),
	).toHaveFocus();
});
