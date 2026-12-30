// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AgentFilter } from "./agent-filter";

const choices = [
	{ agentCode: "70012345", name: "Enrico Bacani" },
	{ agentCode: "70023456", name: "Katrina Peralta" },
	{ agentCode: "70034567", name: "Mia Tan" },
];

const optionNames = () =>
	screen.getAllByRole("option").map((option) => option.textContent);

describe("AgentFilter", () => {
	it("names the whole unit on the trigger with no agent picked, and offers no clear", () => {
		render(<AgentFilter choices={choices} onChange={vi.fn()} value={null} />);
		expect(
			screen.getByRole("button", { name: "Agent: Whole unit" }),
		).toBeVisible();
		expect(
			screen.queryByRole("button", { name: "Show the whole unit" }),
		).toBeNull();
	});

	it("names the picked agent on the trigger", () => {
		render(
			<AgentFilter choices={choices} onChange={vi.fn()} value="70034567" />,
		);
		expect(
			screen.getByRole("button", { name: "Agent: Mia Tan" }),
		).toBeVisible();
	});

	it("opens on the whole unit first, then the agents, and gives back the picked code", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(<AgentFilter choices={choices} onChange={onChange} value={null} />);
		await user.click(screen.getByRole("button", { name: "Agent: Whole unit" }));
		expect(optionNames()).toEqual([
			"Whole unit",
			expect.stringContaining("Enrico Bacani"),
			expect.stringContaining("Katrina Peralta"),
			expect.stringContaining("Mia Tan"),
		]);
		await user.click(screen.getByRole("option", { name: /Katrina Peralta/ }));
		expect(onChange).toHaveBeenCalledExactlyOnceWith("70023456");
		expect(screen.queryByRole("listbox")).toBeNull();
	});

	it("narrows the list to the search, by name or by code", async () => {
		const user = userEvent.setup();
		render(<AgentFilter choices={choices} onChange={vi.fn()} value={null} />);
		await user.click(screen.getByRole("button", { name: "Agent: Whole unit" }));
		await user.type(screen.getByRole("combobox"), "mia");
		expect(optionNames()).toEqual([expect.stringContaining("Mia Tan")]);
		await user.clear(screen.getByRole("combobox"));
		await user.type(screen.getByRole("combobox"), "70012");
		expect(optionNames()).toEqual([expect.stringContaining("Enrico Bacani")]);
	});

	it("returns to the whole unit from its row in the list", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<AgentFilter choices={choices} onChange={onChange} value="70034567" />,
		);
		await user.click(screen.getByRole("button", { name: "Agent: Mia Tan" }));
		await user.click(screen.getByRole("option", { name: "Whole unit" }));
		expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
	});

	it("returns to the whole unit from the clear press, leaving focus on the trigger", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<AgentFilter choices={choices} onChange={onChange} value="70034567" />,
		);
		await user.click(
			screen.getByRole("button", { name: "Show the whole unit" }),
		);
		expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
		expect(
			screen.getByRole("button", { name: "Agent: Mia Tan" }),
		).toHaveFocus();
	});

	it("names an agent it has no row for by their code", () => {
		render(
			<AgentFilter choices={choices} onChange={vi.fn()} value="70099999" />,
		);
		expect(
			screen.getByRole("button", { name: "Agent: 70099999" }),
		).toBeVisible();
	});
});
