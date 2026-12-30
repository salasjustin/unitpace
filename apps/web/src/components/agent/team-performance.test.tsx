// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChallengeProgress } from "@/components/challenge/progress";
import { standingsOf } from "@/components/challenge/standings";
import { TeamPerformance } from "./team-performance";

const field = standingsOf([
	{ agentCode: "70180023", name: "Alex Reyes", points: 23 },
	{ agentCode: "70180024", name: "Bea Santos", points: 40 },
]);

const progress = (goal: ChallengeProgress["goal"]): ChallengeProgress => ({
	id: "c1",
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-15",
	goal,
	...field,
});

const draw = (goal: ChallengeProgress["goal"]) =>
	render(<TeamPerformance agentCode="70180023" progress={progress(goal)} />);

describe("TeamPerformance", () => {
	it("marks each member met or short against the goal, with no team bar", () => {
		draw({ points: 30 });
		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText(/of \d+ team points/)).toBeNull();
		expect(screen.getByText(/30 each to meet the goal/)).toBeInTheDocument();
		const [bea, alex] = screen.getAllByRole("listitem") as [
			HTMLElement,
			HTMLElement,
		];
		expect(within(bea).getByText("Met")).toBeInTheDocument();
		expect(alex).toHaveTextContent("7 short of the goal");
	});

	it("prints the total alone when the challenge sets no goal", () => {
		draw(null);
		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText("Met")).toBeNull();
		expect(screen.getByText(/team points/)).toHaveTextContent("team points");
		expect(screen.queryByText(/of \d+ team points/)).toBeNull();
	});
});
