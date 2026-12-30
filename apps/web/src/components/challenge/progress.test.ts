import { describe, expect, it } from "vitest";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { runningProgress } from "./progress";
import { standingsOf } from "./standings";

/** members in agent-code order, unranked, as `readRunningChallenges` gives them */
const challenge: RunningChallenge = {
	id: "5d7e2a10-3c4b-4f61-8a92-1b0c6e4f7d38",
	title: "April Running Man",
	startDate: "2026-04-01",
	endDate: "2026-04-15",
	goal: { points: 1000 },
	prize: "Dinner at Manam",
	firstDaysFromCoded: null,
	members: [
		{ agentCode: "70180011", name: "Carla Dizon", points: 40 },
		{ agentCode: "70180023", name: "Alex Reyes", points: 268 },
		{ agentCode: "70180031", name: "Bea Santos", points: 312 },
		{ agentCode: "70180045", name: null, points: 268 },
	],
};

describe("runningProgress", () => {
	it("ranks the field and totals it as standingsOf does", () => {
		const progress = runningProgress(challenge);
		const { members, total } = standingsOf(challenge.members);

		expect(progress.members).toEqual(members);
		expect(progress.total).toBe(total);
		// read off the fixture rather than the helper, so a ranking bug in both still fails
		expect(progress.members.map((m) => [m.agentCode, m.place])).toEqual([
			["70180031", 1],
			// level on points, then by name: the unnamed code first
			["70180045", 2],
			["70180023", 2],
			["70180011", 4],
		]);
		expect(progress.total).toBe(888);
	});

	it("keeps the challenge's own window and goal, and nothing the progress does not read", () => {
		expect(runningProgress(challenge)).toMatchObject({
			id: challenge.id,
			title: "April Running Man",
			startDate: "2026-04-01",
			endDate: "2026-04-15",
			goal: { points: 1000 },
		});
		expect(runningProgress(challenge)).not.toHaveProperty("prize");
	});
});
