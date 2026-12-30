// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentSignInCard } from "./agent-sign-in-card";
import type { CloseOutcome } from "./close-seat-dialog";
import type { ResendOutcome } from "./resend-invite-button";

const onClose = async (): Promise<CloseOutcome> => ({ ok: true });

const invited = {
	status: "invited",
	email: "remedios.cabral@example.com",
	invitedOn: "2026-08-14",
	onClose,
	onResend: async (): Promise<ResendOutcome> => ({ ok: true }),
} as const;

describe("AgentSignInCard", () => {
	it("says an unsent invite's email didn't go out and offers the resend", () => {
		render(<AgentSignInCard {...invited} unsent />);
		expect(screen.getByText("Invite email not sent")).toBeVisible();
		expect(
			screen.getByText("Added 14 Aug. Resend invite sends it."),
		).toBeVisible();
		expect(screen.queryByText("Invite not opened")).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Resend invite" }),
		).toBeInTheDocument();
	});

	it("shows a sent invite as not opened", () => {
		render(<AgentSignInCard {...invited} />);
		expect(screen.getByText("Invite not opened")).toBeVisible();
		expect(screen.getByText("Invited 14 Aug")).toBeVisible();
	});

	it("leaves a closed seat its email and nothing to act on", () => {
		render(
			<AgentSignInCard email="remedios.cabral@example.com" status="closed" />,
		);
		expect(screen.getByText("remedios.cabral@example.com")).toBeVisible();
		expect(screen.getByText("Seat closed")).toBeVisible();
		expect(screen.getByText("Sign-in has ended.")).toBeVisible();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});

	it("leaves an active seat its email alone: how it signs in is not the um's business", () => {
		render(
			<AgentSignInCard
				email="remedios.cabral@example.com"
				onClose={onClose}
				status="active"
			/>,
		);
		expect(screen.getByText("Sign-in email")).toBeVisible();
		expect(screen.getByText("remedios.cabral@example.com")).toBeVisible();
		expect(screen.queryByText("Signs in with")).not.toBeInTheDocument();
		expect(screen.queryByText("Google")).not.toBeInTheDocument();
	});

	it("offers Close the seat on a seat that still signs in", () => {
		render(
			<AgentSignInCard
				email="remedios.cabral@example.com"
				onClose={onClose}
				status="active"
			/>,
		);
		expect(
			screen.getByRole("button", { name: "Close the seat" }),
		).toBeInTheDocument();
	});

	it("offers it beside the resend while the invite is still out", () => {
		render(<AgentSignInCard {...invited} />);
		expect(
			screen.getByRole("button", { name: "Resend invite" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Close the seat" }),
		).toBeInTheDocument();
	});

	it("abbreviates september the way the canvas draws it", () => {
		render(<AgentSignInCard {...invited} invitedOn="2026-09-12" />);
		expect(screen.getByText("Invited 12 Sep")).toBeVisible();
	});
});
