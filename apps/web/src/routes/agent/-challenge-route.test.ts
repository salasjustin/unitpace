import { describe, expect, it, vi } from "vitest";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { Route } from "./challenges.$challengeId";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { challenge, getMyChallenge } = vi.hoisted(() => {
	const challenge: RunningChallenge = {
		id: "5d7e2a10-3c4b-4f61-8a92-1b0c6e4f7d38",
		title: "April Running Man",
		startDate: "2026-04-01",
		endDate: "2026-04-09",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
		members: [{ agentCode: "70180023", name: "Alex Tan", points: 6 }],
	};
	return {
		challenge,
		getMyChallenge: vi.fn(async () => challenge as RunningChallenge | null),
	};
});
vi.mock("@/agent/agent.functions", () => ({ getMyChallenge }));

const VIEWER = "70180023";

const loader = () => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({
		params: { challengeId: challenge.id },
		context: { seat: { agentCode: VIEWER } },
	} as never);
};

describe("/agent/challenges/$challengeId", () => {
	it("reads the challenge the address names, and hands the screen what came back with the viewer", async () => {
		await expect(loader()).resolves.toEqual({ challenge, viewer: VIEWER });

		expect(getMyChallenge).toHaveBeenCalledWith({
			data: { challengeId: challenge.id },
		});
	});

	it("answers a challenge the seat may not open with a not found, not an empty page", async () => {
		// not a member, not running today and no such id are the one answer
		getMyChallenge.mockResolvedValueOnce(null);

		await expect(loader()).rejects.toMatchObject({ isNotFound: true });
	});

	it("names the screen in the browser tab the way the nav names challenges", () => {
		expect(Route.options.head?.({} as never)).toEqual({
			meta: [{ title: expect.stringContaining("Challenges") }],
		});
	});
});
