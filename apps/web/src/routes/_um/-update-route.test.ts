import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import type { JourneyGroup } from "@/recruit/journey.server";
import { Route as UpdateIndex } from "./update.index";
import { Route as Persistency } from "./update.persistency";
import { Route as Reports } from "./update.reports";
import { Route as Requirements } from "./update.requirements";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const { reads } = vi.hoisted(() => ({
	reads: {
		team: { manager: null, directs: [] },
		context: { agents: [], plans: [] },
		persistency: { month: { month: "2026-08" }, months: ["2026-08"] },
		persistencyCalls: 0,
		journey: [] as JourneyGroup[],
	},
}));
vi.mock("@/team/team.functions", () => ({
	getUnitTeam: async () => reads.team,
}));
vi.mock("@/carrier/import-context.functions", () => ({
	getImportContext: async () => reads.context,
}));
vi.mock("@/carrier/import.functions", () => ({}));
vi.mock("@/recruit/journey.functions", () => ({
	getJourney: async () => reads.journey,
	// the screen's writes, reached through its actions hook
	addRecruitJourneyItem: vi.fn(),
	renameRecruitJourneyItem: vi.fn(),
	reorderRecruitJourneyItems: vi.fn(),
	moveRecruitJourneyItem: vi.fn(),
}));
vi.mock("@/carrier/persistency.functions", () => ({
	getPersistencyMonth: async () => {
		reads.persistencyCalls += 1;
		return reads.persistency;
	},
}));

describe("/update", () => {
	it("opens on the reports", async () => {
		const { beforeLoad } = UpdateIndex.options;
		if (typeof beforeLoad !== "function")
			throw new Error("expected beforeLoad");

		const thrown = await Promise.resolve()
			.then(() => beforeLoad({} as never))
			.catch((error: unknown) => error);

		expect(isRedirect(thrown) && thrown.options.to).toBe("/update/reports");
	});
});

describe("/update/reports", () => {
	it("reads the roster and the import's context, not the persistency month", async () => {
		const { loader } = Reports.options;
		if (typeof loader !== "function") throw new Error("expected a loader fn");

		await expect(loader({} as never)).resolves.toEqual({
			team: reads.team,
			context: reads.context,
		});
		expect(reads.persistencyCalls).toBe(0);
	});
});

describe("/update/persistency", () => {
	it("reads the persistency month on its own", async () => {
		const { loader } = Persistency.options;
		if (typeof loader !== "function") throw new Error("expected a loader fn");

		await expect(loader({} as never)).resolves.toBe(reads.persistency);
	});
});

describe("/update/requirements", () => {
	it("hands the screen the journey it read, unmapped", async () => {
		const { loader } = Requirements.options;
		if (typeof loader !== "function") throw new Error("expected a loader fn");
		reads.journey.push({
			id: "btc",
			name: "BTC",
			items: [
				{
					id: "btc-paid",
					name: "Paid",
					kind: "payment",
					note: null,
					routes: [],
				},
			],
		});

		await expect(loader({} as never)).resolves.toBe(reads.journey);
	});
});
