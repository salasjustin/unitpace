// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AddUnitRecruitResult } from "@/recruit/off-app.server";
import { AddRecruit } from "./add-recruit";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
beforeEach(() => vi.mocked(toast.success).mockClear());

const AGENTS = [
	{ agentCode: "70098765", name: "Divina Grace Espino" },
	{ agentCode: "70011223", name: "Katrina Peralta" },
];

function show(
	onAdd = vi.fn(
		async (): Promise<AddUnitRecruitResult> => ({
			ok: true,
			recruitId: "r-new",
		}),
	),
) {
	const user = userEvent.setup();
	render(<AddRecruit agents={AGENTS} onAdd={onAdd} />);
	return { user, onAdd };
}

const agentPicker = () => screen.getByRole("button", { name: /^Invited by/ });

async function open(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Add recruit" }));
	return within(screen.getByRole("dialog", { name: "Add recruit" }));
}

async function pickAgent(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
) {
	await user.click(agentPicker());
	const list = screen.getByRole("dialog", { name: "Invited by" });
	await user.click(
		within(list).getByRole("option", { name: new RegExp(name) }),
	);
}

describe("AddRecruit, the um's", () => {
	it("adds someone by name with the agent who invited them", async () => {
		const { user, onAdd } = show();
		const dialog = await open(user);
		expect(agentPicker()).toHaveAccessibleName("Invited by Pick an agent");
		await user.type(dialog.getByLabelText("Name"), "Rose Lim");
		await pickAgent(user, "Katrina Peralta");
		expect(agentPicker()).toHaveAccessibleName("Invited by Katrina Peralta");
		await user.click(dialog.getByRole("button", { name: "Add" }));
		expect(onAdd).toHaveBeenCalledExactlyOnceWith({
			name: "Rose Lim",
			invitedBy: "70011223",
		});
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(toast.success).toHaveBeenCalledWith("Rose Lim added.");
	});

	it("holds a submit with no agent picked at the picker", async () => {
		const { user, onAdd } = show();
		const dialog = await open(user);
		await user.type(dialog.getByLabelText("Name"), "Rose Lim");
		await user.click(dialog.getByRole("button", { name: "Add" }));
		expect(onAdd).not.toHaveBeenCalled();
		expect(agentPicker()).toHaveAccessibleDescription(
			"Pick the agent who invited them.",
		);
		expect(agentPicker()).toHaveFocus();
	});

	it("marks both fields on an empty submit, focusing the name", async () => {
		const { user } = show();
		const dialog = await open(user);
		await user.click(dialog.getByRole("button", { name: "Add" }));
		expect(dialog.getByLabelText("Name")).toHaveFocus();
		expect(dialog.getByLabelText("Name")).toHaveAccessibleDescription(
			"Enter their name.",
		);
		expect(agentPicker()).toHaveAttribute("aria-invalid", "true");
	});

	it.each([
		["unknown_agent", "That agent isn’t in the unit. Pick another."],
		["delisted_agent", "That agent has left the unit. Pick another."],
	] as const)("draws %s at the picker", async (reason, wording) => {
		const { user } = show(vi.fn(async () => ({ ok: false as const, reason })));
		const dialog = await open(user);
		await user.type(dialog.getByLabelText("Name"), "Rose Lim");
		await pickAgent(user, "Divina Grace Espino");
		await user.click(dialog.getByRole("button", { name: "Add" }));
		expect(agentPicker()).toHaveAccessibleDescription(wording);
		expect(agentPicker()).toHaveFocus();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});
});
