import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChallengeDetail } from "@/challenge/compose-challenge.server";
import type { UnitTeam } from "@/team/members";
import { Route } from "./challenges.$challengeId_.compose";

// the endpoints resolve the DB binding, which `cloudflare:workers` refuses to give a test
const {
	detail,
	getChallenge,
	getComposedCatalogue,
	getUnitTeam,
	getOccupationSweep,
} = vi.hoisted(() => {
	const id = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";
	const detail: ChallengeDetail = {
		id,
		title: "April Running Man",
		startDate: "2026-04-01",
		endDate: "2026-04-30",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
		groups: [],
		rows: [],
		members: [],
		score: { challengeId: id, members: [] },
	};
	const team: UnitTeam = {
		directs: [
			{
				id: "s2",
				name: "Bea Santos",
				agentCode: "70180024",
				status: "active",
				joined: null,
				invitedOn: null,
				delistedOn: null,
				inactiveSince: null,
				directs: [],
			},
		],
		manager: { name: "Alex Reyes", agentCode: "70180023" },
	};
	return {
		detail,
		getChallenge: vi.fn(async () => detail as ChallengeDetail | null),
		getComposedCatalogue: vi.fn(async () => []),
		getUnitTeam: vi.fn(async () => team),
		getOccupationSweep: vi.fn(async () => ({
			typed: [{ value: "Pharmacist", clientCount: 2 }],
			list: [{ id: "doctor", name: "Doctor" }],
		})),
	};
});
vi.mock("@/challenge/compose-challenge.functions", () => ({ getChallenge }));
vi.mock("@/activity/compose-catalogue.functions", () => ({
	getComposedCatalogue,
}));
vi.mock("@/team/team.functions", () => ({ getUnitTeam }));
vi.mock("@/activity/occupation-sweep.functions", () => ({
	getOccupationSweep,
}));

const loader = () => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({ params: { challengeId: detail.id } } as never);
};

describe("/challenges/$challengeId/compose", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("reads the challenge, what a row can pay for, who can be in it, the unit's occupations and manila's today", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		// 1am the next day in manila, still the 9th in utc
		vi.setSystemTime(new Date("2026-04-09T17:00:00Z"));

		await expect(loader()).resolves.toEqual({
			challenge: detail,
			catalogue: [],
			candidates: [
				{ agentCode: "70180023", name: "Alex Reyes" },
				{ agentCode: "70180024", name: "Bea Santos" },
			],
			occupations: [{ id: "doctor", name: "Doctor" }],
			today: "2026-04-10",
		});
		expect(getChallenge).toHaveBeenCalledWith({
			data: { challengeId: detail.id },
		});
		expect(getUnitTeam).toHaveBeenCalled();
	});

	it("answers an id no challenge holds with a not found", async () => {
		getChallenge.mockResolvedValueOnce(null);
		await expect(loader()).rejects.toMatchObject({ isNotFound: true });
	});
});
