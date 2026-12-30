import { describe, expect, it, vi } from "vitest";
import type { ChallengeSummary } from "@/challenge/compose-challenge.server";
import type { PresetsRead } from "@/challenge/start-challenge.server";
import { Route } from "./challenges.index";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { listed, presets } = vi.hoisted(() => ({
	listed: [
		{
			id: "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b",
			title: "April Running Man",
			startDate: "2026-04-01",
			endDate: "2026-04-30",
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
		},
	] satisfies ChallengeSummary[],
	presets: {
		posters: [],
		earlier: [
			{
				id: "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b",
				title: "April Running Man",
				startDate: "2026-04-01",
				endDate: "2026-04-30",
				rowCount: 9,
			},
		],
	} satisfies PresetsRead,
}));
vi.mock("@/challenge/compose-challenge.functions", () => ({
	getChallenges: async () => listed,
	getPresets: async () => presets,
}));

const { loader } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");

describe("/challenges", () => {
	it("hands the screen the list and what a new challenge can start from, unmapped", async () => {
		const loaded = await loader({} as never);
		expect(loaded.challenges).toBe(listed);
		expect(loaded.presets).toBe(presets);
	});
});
