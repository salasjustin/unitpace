import { describe, expect, it, vi } from "vitest";
import type { AgentSales } from "@/carrier/agent-sales.server";
import type { PeriodChoice } from "@/components/um/segmented-switch";
import type { Leaderboard } from "@/rank/leaderboard.server";
import { Route } from "./production";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { read, board, calls } = vi.hoisted(() => {
	const board: Leaderboard = {
		period: { start: "2026-09-01", end: "2026-09-15" },
		production: [],
		total: { api: 0, cases: 0 },
		asOf: null,
		bounds: null,
	};
	return {
		board,
		calls: [] as unknown[],
		read: {
			carrier: null as AgentSales | null,
		},
	};
});
vi.mock("@/rank/production.functions", () => ({
	getProduction: async (input: unknown) => {
		calls.push(input);
		return {
			carrier: read.carrier,
			promotion: null,
			rank: null,
			leaderboard: board,
		};
	},
}));

// a loader is a function or the object form; this one takes only its deps off its context
const { loader, loaderDeps } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");
if (!loaderDeps) throw new Error("expected loader deps");
// the router hands the loader what loaderDeps took off the validated search
const load = (search: PeriodChoice = { scope: "month" }) =>
	loader({ deps: loaderDeps({ search } as never) } as never);

describe("/agent/production", () => {
	it("reads the period the url's scope names", async () => {
		calls.length = 0;

		await load({ scope: "year" });

		expect(calls).toEqual([{ data: { scope: "year" } }]);
	});

	it("reads the custom span the url names", async () => {
		calls.length = 0;

		await load({ scope: "custom", from: "2026-03-01", to: "2026-03-31" });

		expect(calls).toEqual([
			{ data: { scope: "custom", from: "2026-03-01", to: "2026-03-31" } },
		]);
	});

	it("hands the screen the board the read returned, unmapped", async () => {
		read.carrier = null;

		await expect(load()).resolves.toMatchObject({
			leaderboard: board,
		});
	});

	it("hands the screen the carrier's period as the read returned it, unmapped", async () => {
		const carrier: AgentSales = {
			period: { start: "2026-09-01", end: "2026-09-15" },
			api: 50_000,
			cases: 2,
			averageCaseSize: 25_000,
			target: 100_000,
			perAgentMonthly: 100_000,
			byPlan: { plans: [], rest: null },
			chart: [
				{ month: "2026-09", api: 50_000, lastYear: null, target: 100_000 },
			],
			asOf: "2026-09-14",
		};
		read.carrier = carrier;

		const { sales } = await load();

		expect(sales).toBe(carrier);
	});

	it("hands a seat with no carrier period through as none", async () => {
		read.carrier = null;

		const { sales } = await load();

		expect(sales).toBeNull();
	});
});
