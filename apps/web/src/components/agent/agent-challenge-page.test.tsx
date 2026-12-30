// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { AgentChallengePage } from "./agent-challenge-page";

const VIEWER = "70180023";

const challenge = (prize: string | null): RunningChallenge => ({
	id: "5d7e2a10-3c4b-4f61-8a92-1b0c6e4f7d38",
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-15",
	goal: { points: 300 },
	prize,
	firstDaysFromCoded: null,
	members: [
		{ agentCode: VIEWER, name: "Alex Reyes", points: 268 },
		{ agentCode: "70180031", name: "Bea Santos", points: 312 },
	],
});

it("heads the page with the challenge and ranks its field with the viewer marked", () => {
	render(<AgentChallengePage agentCode={VIEWER} challenge={challenge(null)} />);
	expect(
		screen.getByRole("heading", { level: 1, name: "April Running Man" }),
	).toBeInTheDocument();
	const standings = screen.getByRole("region", { name: "Team performance" });
	const [first, second] = within(standings).getAllByRole("listitem") as [
		HTMLElement,
		HTMLElement,
	];
	expect(first).toHaveTextContent("Bea Santos");
	expect(within(first).queryByText("You")).toBeNull();
	expect(second).toHaveTextContent("Alex Reyes");
	expect(within(second).getByText("You")).toBeInTheDocument();
	expect(screen.queryByRole("region", { name: "Prize" })).toBeNull();
});

it("says what the challenge pays where the um set a prize", () => {
	render(
		<AgentChallengePage
			agentCode={VIEWER}
			challenge={challenge("Dinner at Manam")}
		/>,
	);
	const card = screen.getByRole("region", { name: "Prize" });
	expect(within(card).getByText("Dinner at Manam")).toBeInTheDocument();
});
