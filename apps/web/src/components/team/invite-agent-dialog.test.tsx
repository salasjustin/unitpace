// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	InviteAgentDialog,
	type InviteAgentDialogProps,
} from "./invite-agent-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

function renderDialog(overrides: Partial<InviteAgentDialogProps> = {}) {
	const props: InviteAgentDialogProps = {
		open: true,
		onOpenChange: vi.fn(),
		today: "2026-09-16",
		onInvite: vi.fn(async () => ({ ok: true as const, seatId: "s1" })),
		...overrides,
	};
	render(<InviteAgentDialog {...props} />);
	return props;
}

async function fill(
	user: ReturnType<typeof userEvent.setup>,
	code = "70106990",
) {
	await user.type(screen.getByLabelText("Name"), "Remedios Cabral");
	await user.type(
		screen.getByLabelText("Email"),
		"remedios.cabral@example.com",
	);
	if (code) await user.type(screen.getByLabelText("Agent code"), code);
}

const send = () => screen.getByRole("button", { name: "Send invite" });

afterEach(() => {
	vi.useRealTimers();
});

describe("InviteAgentDialog", () => {
	it("holds the send until the form is filled in at all", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog();

		expect(send()).toHaveAttribute("aria-disabled", "true");
		await user.click(send());
		expect(onInvite).not.toHaveBeenCalled();

		await user.type(screen.getByLabelText("Name"), "Rosario");
		expect(send()).toHaveAttribute("aria-disabled", "false");
	});

	it("marks nothing until the first submit, then focuses the first refusal", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog();
		expect(screen.queryByText("Enter the name.")).not.toBeInTheDocument();
		await user.type(
			screen.getByLabelText("Email"),
			"remedios.cabral@example.com",
		);
		await user.click(send());
		expect(await screen.findByText("Enter the name.")).toBeVisible();
		expect(screen.getByText("Enter the agent code.")).toBeVisible();
		expect(screen.getByLabelText("Name")).toHaveFocus();
		expect(onInvite).not.toHaveBeenCalled();
	});

	it("clears a refusal as the field is corrected", async () => {
		const user = userEvent.setup();
		renderDialog();
		await user.type(screen.getByLabelText("Agent code"), "70106990");
		await user.click(send());
		await user.type(await screen.findByLabelText("Name"), "Rosario");
		expect(screen.queryByText("Enter the name.")).not.toBeInTheDocument();
	});

	it("shows a Sent that passes on its own, and holds the send again", async () => {
		// the clock still runs: the dialog's own focus work is on timers this test must not hold
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		// the mount keeps the dialog open: the real caller closes it off onOpenChange
		renderDialog();
		await fill(user);
		await user.click(send());
		// the answer lands in a microtask the click never awaited
		await act(async () => {});

		const sent = screen.getByRole("button", { name: "Sent" });
		expect(sent).toHaveAttribute("aria-disabled", "true");

		await act(async () => {
			vi.advanceTimersByTime(3000);
		});
		expect(send()).toHaveAttribute("aria-disabled", "true");
	});

	it("sends the agent invite with the appointment date and closes", async () => {
		const user = userEvent.setup();
		const { onInvite, onOpenChange } = renderDialog();
		expect(screen.getByLabelText("Appointment date")).toHaveValue("2026-09-16");
		await fill(user);
		await user.click(send());
		expect(onInvite).toHaveBeenCalledWith({
			name: "Remedios Cabral",
			email: "remedios.cabral@example.com",
			agentCode: "70106990",
			role: "agent",
			appointmentDate: "2026-09-16",
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"Invite sent to Remedios Cabral.",
		);
	});

	it("closes without an error when the seat is saved but its email fails", async () => {
		const user = userEvent.setup();
		const onInvite = vi.fn(async () => ({
			ok: false as const,
			reason: "email_failed" as const,
			seatId: "s1",
		}));
		const { onOpenChange } = renderDialog({ onInvite });
		await fill(user);
		await user.click(send());
		expect(onInvite).toHaveBeenCalledTimes(1);
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(
			screen.queryByText("The invite didn't send. Try again."),
		).not.toBeInTheDocument();
		expect(toasted).not.toHaveBeenCalled();
	});

	it("stays open and says the invite didn't send when the call throws", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({
			onInvite: async () => {
				throw new Error("offline");
			},
		});
		await fill(user);
		await user.click(send());
		expect(
			await screen.findByText("The invite didn't send. Try again."),
		).toBeVisible();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("holds the send while pending", async () => {
		const user = userEvent.setup();
		const onInvite = vi.fn(() => new Promise<never>(() => {}));
		renderDialog({ onInvite });
		await fill(user);
		await user.click(send());
		const pending = await screen.findByRole("button", { name: "Sending…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await user.click(pending);
		expect(onInvite).toHaveBeenCalledTimes(1);
	});

	it("puts a taken agent code on its field and focuses it", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({
			onInvite: vi.fn(async () => ({
				ok: false as const,
				reason: "agent_code_taken" as const,
			})),
		});
		await fill(user);
		await user.click(send());
		expect(
			await screen.findByText("That agent code already has a seat."),
		).toBeVisible();
		expect(screen.getByLabelText("Agent code")).toHaveFocus();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("shows no role picker to a viewer who may invite agents only", () => {
		renderDialog();
		expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
		expect(
			screen.getByRole("dialog", { name: "Invite agent" }),
		).toBeInTheDocument();
	});

	it("starts on agent and retitles the dialog for an admin", async () => {
		const user = userEvent.setup();
		renderDialog({ roles: ["agent", "admin"] });
		expect(screen.getByRole("radio", { name: "Agent" })).toBeChecked();
		await user.click(screen.getByRole("radio", { name: "Admin" }));
		expect(
			screen.getByRole("dialog", { name: "Invite admin" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Agent code (optional)")).toBeVisible();
		expect(screen.getByText(/Only if this admin also sells/)).toBeVisible();
	});

	it("sends an admin invite without an agent code", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog({ roles: ["agent", "admin"] });
		await user.click(screen.getByRole("radio", { name: "Admin" }));
		await fill(user, "");
		await user.click(send());
		expect(onInvite).toHaveBeenCalledWith({
			name: "Remedios Cabral",
			email: "remedios.cabral@example.com",
			agentCode: null,
			role: "admin",
			appointmentDate: "2026-09-16",
		});
	});

	it("opens on the row it was pressed from, with the email left to type", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog({
			prefill: {
				name: "Imelda Cruz",
				agentCode: "70106355",
				appointmentDate: "2019-03-04",
			},
		});

		expect(screen.getByLabelText("Name")).toHaveValue("Imelda Cruz");
		expect(screen.getByLabelText("Agent code")).toHaveValue("70106355");
		// the carrier's own date, not today: the invite writes it onto the agent row either way
		expect(screen.getByLabelText("Appointment date")).toHaveValue("2019-03-04");
		const email = screen.getByLabelText("Email");
		expect(email).toHaveValue("");
		expect(email).toHaveFocus();

		await user.type(email, "imelda.cruz@example.com");
		await user.click(send());
		expect(onInvite).toHaveBeenCalledWith({
			name: "Imelda Cruz",
			email: "imelda.cruz@example.com",
			agentCode: "70106355",
			role: "agent",
			appointmentDate: "2019-03-04",
		});
	});

	it("leaves the prefilled fields editable", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog({
			prefill: {
				name: "Imelda Cruz",
				agentCode: "70106355",
				appointmentDate: "2019-03-04",
			},
		});

		await user.clear(screen.getByLabelText("Agent code"));
		await user.type(screen.getByLabelText("Agent code"), "70106356");
		await user.type(screen.getByLabelText("Email"), "imelda.cruz@example.com");
		await user.click(send());
		expect(onInvite).toHaveBeenCalledWith(
			expect.objectContaining({ agentCode: "70106356" }),
		);
	});

	it("opens on today where the carrier recorded no appointment date", () => {
		renderDialog({
			prefill: {
				name: "Imelda Cruz",
				agentCode: "70106355",
				appointmentDate: null,
			},
		});
		expect(screen.getByLabelText("Appointment date")).toHaveValue("2026-09-16");
	});

	it("drops the missing-code refusal on a switch to admin", async () => {
		const user = userEvent.setup();
		const { onInvite } = renderDialog({ roles: ["agent", "admin"] });
		await fill(user, "");
		await user.click(send());
		expect(await screen.findByText("Enter the agent code.")).toBeVisible();
		expect(onInvite).not.toHaveBeenCalled();
		await user.click(screen.getByRole("radio", { name: "Admin" }));
		expect(screen.queryByText("Enter the agent code.")).not.toBeInTheDocument();
	});
});
