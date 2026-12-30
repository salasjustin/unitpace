import { describe, expect, it, vi } from "vitest";
import type { RowClientCount } from "@/challenge/challenge-clients.server";
import type { ChallengeDetail } from "@/challenge/compose-challenge.server";
import { Route } from "./challenges.$challengeId";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { detail, getChallenge, getRowClientCounts, getOccupationSweep } =
	vi.hoisted(() => {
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
			rows: [
				{
					id: "row-1",
					funnelStep: "approached",
					activityTypeId: null,
					activityName: null,
					variants: [],
					rule: { countDays: false, minApi: null },
					client: null,
					pointsEach: 10,
					forEveryN: 25,
					dailyCap: 10,
					totalCap: null,
					groupId: null,
				},
			],
			members: [{ agentCode: "70180023", name: "Alex Reyes" }],
			score: {
				challengeId: id,
				members: [
					{
						agentCode: "70180023",
						rows: [{ rowId: "row-1", count: 50, points: 20 }],
						total: 20,
					},
				],
			},
		};
		return {
			detail,
			getChallenge: vi.fn(async () => detail as ChallengeDetail | null),
			getRowClientCounts: vi.fn(async (): Promise<RowClientCount[]> => []),
			getOccupationSweep: vi.fn(async () => ({
				typed: [],
				list: [{ id: "doctor", name: "Doctor" }],
			})),
		};
	});
vi.mock("@/challenge/compose-challenge.functions", () => ({
	getChallenge,
	getRowClientCounts,
	removeChallenge: vi.fn(),
}));
vi.mock("@/activity/occupation-sweep.functions", () => ({
	getOccupationSweep,
}));

const loader = () => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({ params: { challengeId: detail.id } } as never);
};

describe("/challenges/$challengeId", () => {
	it("reads the challenge the address names, and hands the screen what came back", async () => {
		await expect(loader()).resolves.toEqual({
			challenge: detail,
			clientCounts: [],
			occupations: [],
		});

		expect(getChallenge).toHaveBeenCalledWith({
			data: { challengeId: detail.id },
		});
	});

	it("counts the unit's clients only for a challenge with a row on client history", async () => {
		const [row] = detail.rows;
		if (row === undefined) throw new Error("no row");
		const doctors: ChallengeDetail = {
			...detail,
			rows: [
				{
					...row,
					id: "row-2",
					funnelStep: "submitted",
					client: {
						occupationId: "doctor",
						reachedStep: "presented",
						neverStep: "closed",
						idleDays: 60,
					},
				},
			],
		};
		const counts: RowClientCount[] = [
			{
				rowId: "row-2",
				clients: 47,
				agents: 9,
				occupations: [{ occupation: "doctor", clients: 47 }],
			},
		];
		getChallenge.mockResolvedValueOnce(doctors);
		getRowClientCounts.mockResolvedValueOnce(counts);

		await expect(loader()).resolves.toMatchObject({
			clientCounts: counts,
			occupations: [{ id: "doctor", name: "Doctor" }],
		});
		expect(getRowClientCounts).toHaveBeenCalledWith({
			data: { challengeId: detail.id },
		});
	});

	it("reads no counts for a challenge that pays for any client", async () => {
		getRowClientCounts.mockClear();
		getOccupationSweep.mockClear();

		await loader();

		expect(getRowClientCounts).not.toHaveBeenCalled();
		expect(getOccupationSweep).not.toHaveBeenCalled();
	});

	it("answers an id no challenge holds with a not found, not an empty page", async () => {
		getChallenge.mockResolvedValueOnce(null);

		await expect(loader()).rejects.toMatchObject({ isNotFound: true });
	});
});
