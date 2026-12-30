// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChallengeSummary } from "@/challenge/compose-challenge.server";
import { PRESETS } from "@/challenge/presets";
import { pickRange } from "@/testing/pick-range";
import { ChallengesList, type ChallengesListProps } from "./challenges-list";

const listed: ChallengeSummary[] = [
	{
		id: "a",
		title: "May Sprint",
		startDate: "2026-05-01",
		endDate: "2026-05-31",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
	},
	{
		id: "b",
		title: "April Running Man",
		startDate: "2026-04-01",
		endDate: "2026-04-15",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
	},
	{
		id: "c",
		title: "March Push",
		startDate: "2026-03-01",
		endDate: "2026-03-31",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
	},
];

function setup(overrides: Partial<ChallengesListProps> = {}) {
	const props: ChallengesListProps = {
		challenges: listed,
		today: "2026-04-09",
		challengeLink: (challenge) => (
			<a href={`/challenges/${challenge.id}`}>{challenge.title}</a>
		),
		onCreate: vi.fn(async () => ({ ok: true as const, id: "new" })),
		presets: {
			posters: PRESETS.map((preset) => ({
				...preset,
				rows: preset.rows.map((row) => ({ ...row, missing: null })),
			})),
			earlier: [],
		},
		onStartFrom: vi.fn(async () => ({
			ok: true as const,
			id: "new",
			skipped: [],
		})),
		composerLink: (id, children) => (
			<a href={`/challenges/${id}/compose`}>{children}</a>
		),
		...overrides,
	};
	render(<ChallengesList {...props} />);
	return { props, user: userEvent.setup() };
}

describe("ChallengesList", () => {
	it("lays the challenges out running, then upcoming, then ended", () => {
		setup();
		expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
			["April Running Man", "May Sprint", "March Push"],
		);
	});

	it("marks each card with where it stands today", () => {
		setup();
		const cards = screen.getAllByRole("listitem").slice(1);
		expect(
			cards.map(
				(card) =>
					within(card).getByText(/^(Running|Upcoming|Ended)$/).textContent,
			),
		).toEqual(["Running", "Upcoming", "Ended"]);
	});

	it("draws no phase headings or counts", () => {
		setup();
		expect(screen.queryByRole("region")).not.toBeInTheDocument();
		expect(
			screen.queryAllByRole("heading").map((heading) => heading.textContent),
		).toEqual(["Challenges"]);
	});

	it("opens the new challenge modal from the first card", async () => {
		const { user } = setup();
		const first = screen.getAllByRole("listitem")[0] as HTMLElement;
		const create = within(first).getByRole("button", { name: "New challenge" });
		expect(create).toHaveAttribute("aria-haspopup", "dialog");
		await user.click(create);
		expect(
			screen.getByRole("dialog", { name: "New challenge" }),
		).toBeInTheDocument();
	});

	it("hands focus back to the first card's press when the modal closes", async () => {
		const { user } = setup();
		const first = screen.getAllByRole("listitem")[0] as HTMLElement;
		const create = within(first).getByRole("button", { name: "New challenge" });
		await user.click(create);
		await user.keyboard("{Escape}");
		expect(create).toHaveFocus();
	});

	it("shows only the create card when the unit has no challenges", async () => {
		const { user } = setup({ challenges: [] });
		expect(screen.getAllByRole("listitem")).toHaveLength(1);
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "New challenge" }));
		expect(
			screen.getByRole("dialog", { name: "New challenge" }),
		).toBeInTheDocument();
	});

	it("offers no copy control on the list; copying is the modal's", () => {
		setup();
		expect(
			screen.queryByRole("button", { name: /copy|duplicate/i }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: /copy|duplicate/i }),
		).not.toBeInTheDocument();
	});

	it("draws no presets section, only the unit's own challenges", () => {
		setup();
		expect(screen.queryByText(/preset/i)).not.toBeInTheDocument();
		expect(screen.getAllByRole("link")).toHaveLength(listed.length);
	});

	it("starts from scratch with a title and two dates, through the plain create", async () => {
		const { user, props } = setup();
		await user.click(screen.getByRole("button", { name: "New challenge" }));
		const dialog = screen.getByRole("dialog", { name: "New challenge" });
		await user.click(
			within(dialog).getByRole("button", { name: "Start from scratch" }),
		);
		await user.type(within(dialog).getByLabelText("Title"), "June Push");
		await pickRange(user, "2026-06-01", "2026-06-30");
		await user.click(
			within(dialog).getByRole("button", { name: "Create challenge" }),
		);
		expect(props.onCreate).toHaveBeenCalledWith({
			title: "June Push",
			startDate: "2026-06-01",
			endDate: "2026-06-30",
		});
		expect(props.onStartFrom).not.toHaveBeenCalled();
	});

	it("creates the later day pressed first as the end", async () => {
		const { user, props } = setup();
		await user.click(screen.getByRole("button", { name: "New challenge" }));
		const dialog = screen.getByRole("dialog", { name: "New challenge" });
		await user.click(
			within(dialog).getByRole("button", { name: "Start from scratch" }),
		);
		await user.type(within(dialog).getByLabelText("Title"), "June Push");
		await pickRange(user, "2026-06-30", "2026-06-01");
		await user.click(
			within(dialog).getByRole("button", { name: "Create challenge" }),
		);
		expect(props.onCreate).toHaveBeenCalledWith({
			title: "June Push",
			startDate: "2026-06-01",
			endDate: "2026-06-30",
		});
	});
});
