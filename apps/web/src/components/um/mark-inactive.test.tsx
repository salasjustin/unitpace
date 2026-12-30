// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TeamMember } from "@/team/members";
import { InactiveToggle, type SetInactive } from "./mark-inactive";

const lorna: TeamMember = {
	id: "70104001",
	name: "Lorna Aquino",
	agentCode: "70104001",
	status: "active",
	joined: "2018-02-03",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: "2026-11-12",
	directs: [],
};
const active = { ...lorna, inactiveSince: null };

function mount(onSet: SetInactive, member: TeamMember = lorna) {
	const view = render(
		<InactiveToggle member={member} onSet={onSet} upline={null} />,
	);
	return {
		...view,
		rerenderWith: (next: TeamMember) =>
			view.rerender(
				<InactiveToggle member={next} onSet={onSet} upline={null} />,
			),
	};
}

const toggle = () =>
	screen.getByRole("button", {
		name: /^(Mark active|Mark inactive|Marking…)$/,
	});

describe("InactiveToggle, Mark active", () => {
	it("holds the press while its write is in flight, so a second press writes nothing", async () => {
		const user = userEvent.setup();
		let settle: (refusal: string | null) => void = () => {};
		const onSet = vi.fn(
			() =>
				new Promise<string | null>((resolve) => {
					settle = resolve;
				}),
		);
		mount(onSet);

		await user.click(toggle());
		await user.click(toggle());

		expect(onSet).toHaveBeenCalledTimes(1);
		expect(toggle()).toHaveTextContent("Marking…");
		expect(toggle()).toHaveAttribute("aria-disabled", "true");
		await act(async () => settle(null));
	});

	it("draws a refusal beside the press, and drops it once the label flips", async () => {
		const user = userEvent.setup();
		const { rerenderWith } = mount(
			vi.fn(async () => "That agent is no longer on the team."),
		);

		await user.click(toggle());
		expect(
			await screen.findByText("That agent is no longer on the team."),
		).toBeInTheDocument();
		expect(toggle()).toHaveAccessibleDescription(
			"That agent is no longer on the team.",
		);

		rerenderWith(active);
		expect(toggle()).toHaveTextContent("Mark inactive");
		expect(
			screen.queryByText("That agent is no longer on the team."),
		).toBeNull();
	});

	it("drops a refusal once the page shows another agent", async () => {
		const user = userEvent.setup();
		const { rerenderWith } = mount(
			vi.fn(async () => "That agent is no longer on the team."),
		);

		await user.click(toggle());
		expect(
			await screen.findByText("That agent is no longer on the team."),
		).toBeInTheDocument();

		// the router keeps this press mounted across agents: the next one is tagged too
		rerenderWith({
			...lorna,
			id: "70105843",
			agentCode: "70105843",
			name: "Divina Grace Espino",
		});
		expect(toggle()).toHaveTextContent("Mark active");
		expect(
			screen.queryByText("That agent is no longer on the team."),
		).toBeNull();
		expect(toggle()).not.toHaveAccessibleDescription();
	});

	it("says a write that threw didn't save", async () => {
		const user = userEvent.setup();
		mount(
			vi.fn(async () => {
				throw new Error("offline");
			}),
		);

		await user.click(toggle());

		expect(
			await screen.findByText("That didn’t save. Try again."),
		).toBeInTheDocument();
	});

	it("keeps focus on the press as its label flips, and says so", async () => {
		const user = userEvent.setup();
		const { rerenderWith } = mount(vi.fn(async () => null));

		await user.click(toggle());
		rerenderWith(active);

		expect(toggle()).toHaveTextContent("Mark inactive");
		expect(toggle()).toHaveFocus();
		await waitFor(() =>
			expect(screen.getByText("Lorna Aquino is active again.")).toHaveAttribute(
				"aria-live",
				"polite",
			),
		);
	});
});
