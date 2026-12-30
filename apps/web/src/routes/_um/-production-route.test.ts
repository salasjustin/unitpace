import { describe, expect, it, vi } from "vitest";
import type { PeriodChoice } from "@/components/um/segmented-switch";
import { Route } from "./index";

// the endpoints resolve the DB binding, which `cloudflare:workers` refuses to give a test
const { calls, MIA, agentRead } = vi.hoisted(() => ({
	calls: [] as unknown[],
	MIA: "70106992",
	agentRead: { leaderboard: "MIA's board" },
}));
vi.mock("@/carrier/performance.functions", () => ({
	getPerformance: async (input: unknown) => {
		calls.push(input);
		return null;
	},
}));
vi.mock("@/carrier/issued-sales.functions", () => ({
	getRecentSales: async (input: unknown) => {
		calls.push(input);
		return { rows: [], next: null };
	},
}));
vi.mock("@/rank/production.functions", () => ({
	getUnitAgentProduction: async (input: { data: { agent?: string } }) => {
		calls.push(input);
		return {
			choices: [],
			production: input.data.agent === MIA ? agentRead : null,
		};
	},
}));
vi.mock("@/settings/settings.functions", () => ({
	saveUnitSalesTargets: async () => undefined,
}));

const { loader, loaderDeps } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");
if (!loaderDeps) throw new Error("expected loader deps");
// the router hands the loader what loaderDeps took off the validated search
const load = (search: PeriodChoice & { agent?: string }) =>
	loader({ deps: loaderDeps({ search } as never) } as never);

describe("/, Production", () => {
	it("reads the period the url's scope names", async () => {
		calls.length = 0;

		await load({ scope: "year" });

		expect(calls).toContainEqual({ data: { scope: "year" } });
	});

	it("reads the custom span the url names", async () => {
		calls.length = 0;

		await load({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });

		expect(calls).toContainEqual({
			data: { scope: "custom", from: "2026-03-01", to: "2026-03-31" },
		});
	});

	it("reads the first page of recent sales beside the period", async () => {
		calls.length = 0;

		const loaded = await load({ scope: "month" });

		expect(calls).toContainEqual({ data: {} });
		expect(loaded).toEqual({
			view: "unit",
			choices: [],
			performance: null,
			recentSales: { rows: [], next: null },
		});
	});

	it("reads only the named agent, in one call, when the unit carries them", async () => {
		calls.length = 0;

		const loaded = await load({ scope: "year", agent: MIA });

		expect(calls).toEqual([{ data: { scope: "year", agent: MIA } }]);
		expect(loaded).toEqual({
			view: "agent",
			choices: [],
			production: agentRead,
		});
	});

	it("falls back to the unit's period, without the agent, for a code the unit never carried", async () => {
		calls.length = 0;

		const loaded = await load({ scope: "year", agent: "99999999" });

		expect(calls).toHaveLength(3);
		expect(calls).toContainEqual({
			data: { scope: "year", agent: "99999999" },
		});
		expect(calls).toContainEqual({ data: { scope: "year" } });
		expect(calls).toContainEqual({ data: {} });
		expect(loaded).toMatchObject({ view: "unit", performance: null });
	});
});
