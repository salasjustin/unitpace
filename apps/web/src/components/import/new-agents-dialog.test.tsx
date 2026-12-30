// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { newAgent } from "./fixtures";
import {
	NewAgentsDialog,
	type NewAgentsDialogProps,
} from "./new-agents-dialog";

const KARINA = newAgent();
const ANA = newAgent({
	agentCode: "70106991",
	name: "REYES, ANA",
	service: { dateAppointed: "2024-01-08", dateTerminated: "2026-04-30" },
});
/** only the agent list carries dates, and this code rode in on a nap sales row */
const RENATO = newAgent({
	agentCode: "70106992",
	name: "LAZARO, RENATO",
	from: "NAP",
	service: undefined,
});

function renderDialog(over: Partial<NewAgentsDialogProps> = {}) {
	const props: NewAgentsDialogProps = {
		open: true,
		onOpenChange: vi.fn(),
		agents: [KARINA],
		sources: ["AGENT LIST.xlsx"],
		...over,
	};
	return { ...props, ...render(<NewAgentsDialog {...props} />) };
}

describe("NewAgentsDialog", () => {
	it("heads the list with its count, taking the verb along with it", () => {
		const one = renderDialog();
		expect(
			screen.getByText("1 agent will be added to Team"),
		).toBeInTheDocument();
		one.unmount();

		renderDialog({ agents: [KARINA, ANA, RENATO] });
		expect(
			screen.getByText("3 agents will be added to Team"),
		).toBeInTheDocument();
	});

	it("lists every row it was handed, by name and by code", () => {
		renderDialog({ agents: [KARINA, ANA, RENATO] });
		const list = screen.getByRole("table", {
			name: "Agents that will be added to Team",
		});

		expect(
			within(list)
				.getAllByRole("columnheader")
				.map((head) => head.textContent),
		).toEqual(["Name", "Agent code", "Service"]);
		// the head row, then one per agent
		expect(within(list).getAllByRole("row")).toHaveLength(4);
		for (const agent of [KARINA, ANA, RENATO]) {
			expect(within(list).getByText(agent.name)).toBeInTheDocument();
			expect(within(list).getByText(agent.agentCode)).toBeInTheDocument();
		}
	});

	it("keeps an appointment, a termination and no dates at all three different readings", () => {
		renderDialog({ agents: [KARINA, ANA, RENATO] });

		expect(screen.getByText("Appointed 3 Mar 2026")).toBeInTheDocument();
		expect(screen.getByText("Left 30 Apr 2026")).toBeInTheDocument();
		expect(screen.getByText("No date in this pull")).toBeInTheDocument();
	});

	it("names the staged files the rows were read off", () => {
		renderDialog({
			agents: [KARINA, RENATO],
			sources: ["AGENT LIST.xlsx", "NAP.xlsx"],
		});

		expect(
			screen.getByText("Read from AGENT LIST.xlsx and NAP.xlsx"),
		).toBeInTheDocument();
	});

	it("offers nothing to press but the way out", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({ agents: [KARINA, ANA] });
		const dialog = screen.getByRole("dialog");

		expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
		// the footer's way out and the vendored content's own close, and nothing else
		const presses = within(dialog).getAllByRole("button");
		expect(presses.map((press) => press.textContent)).toEqual([
			"Close",
			"Close",
		]);

		await user.click(presses[0] as HTMLElement);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("reaches the way out without a mouse", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({ agents: [KARINA, ANA] });

		// the vendored dialog moves focus inside on open; the footer's press leads the content
		await waitFor(() =>
			expect(screen.getAllByRole("button", { name: "Close" })[0]).toHaveFocus(),
		);
		await user.keyboard("{Enter}");

		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});
