import { describe, expect, it, vi } from "vitest";
import type { ComposerCategory } from "@/activity/compose-catalogue.server";
import { unit } from "@/unit";
import { Route as Categories } from "./activities.categories";
import { Route as Activities } from "./activities.index";
import { Route as Sales } from "./sales";

// the endpoints resolve bindings `cloudflare:workers` refuses a test
const { calls, composed } = vi.hoisted(() => ({
	calls: [] as Array<[string, unknown]>,
	composed: [] as ComposerCategory[],
}));
vi.mock("@/home/activities.functions", () => ({
	getSalesPage: async (input: unknown) => {
		calls.push(["sales", input]);
		return null;
	},
	getUnitEventsPage: async (input: unknown) => {
		calls.push(["unit-events", input]);
		return null;
	},
}));
vi.mock("@/activity/compose-catalogue.functions", () => ({
	getComposedCatalogue: async (input: unknown) => {
		calls.push(["catalogue", input]);
		return composed;
	},
}));
vi.mock("@/activity/unit-event.functions", () => ({}));

/** the loader as the router runs it: handed what loaderDeps took off the validated search */
function loaderOf(route: { options: object }) {
	const { loader, loaderDeps, validateSearch } = route.options as {
		loader?: unknown;
		loaderDeps?: (opts: never) => unknown;
		validateSearch?: { parse: (search: unknown) => unknown };
	};
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return (
		search: {
			scope?: string;
			from?: string;
			to?: string;
			recruitMonth?: string;
			agent?: string;
		} = {},
	) => {
		calls.length = 0;
		return loader({
			deps: loaderDeps?.({
				search: validateSearch?.parse(search) ?? search,
			} as never),
		} as never) as Promise<unknown>;
	};
}

describe("/sales", () => {
	const load = loaderOf(Sales);

	it("reads the span the url names, and nothing about recruiting", async () => {
		await load({ scope: "year", recruitMonth: "2026-04" });

		expect(calls).toEqual([["sales", { data: { scope: "year" } }]]);
	});

	it("reads the days a custom span names", async () => {
		await load({
			scope: "custom",
			from: "2026-09-01",
			to: "2026-09-12",
			recruitMonth: "2026-04",
		});

		expect(calls).toEqual([
			[
				"sales",
				{ data: { scope: "custom", from: "2026-09-01", to: "2026-09-12" } },
			],
		]);
	});

	it("hands the agent the url names to the one read", async () => {
		await load({ scope: "year", agent: "70106992" });

		expect(calls).toEqual([
			["sales", { data: { scope: "year", agent: "70106992" } }],
		]);
	});
});

describe("/activities", () => {
	it("reads the catalogue and the unit's events together, whatever period the url names", async () => {
		await loaderOf(Activities)({ scope: "year" });

		expect(calls).toEqual(
			expect.arrayContaining([
				["catalogue", undefined],
				["unit-events", { data: {} }],
			]),
		);
		expect(calls).toHaveLength(2);
	});

	it("hands the agent the url names to the unit events read, never to the catalogue", async () => {
		await loaderOf(Activities)({ agent: "70106992" });

		expect(calls).toEqual(
			expect.arrayContaining([
				["catalogue", undefined],
				["unit-events", { data: { agent: "70106992" } }],
			]),
		);
		expect(calls).toHaveLength(2);
	});

	it("hands the composer the catalogue unmapped, and the section its own read", async () => {
		composed.push({
			id: "advertisement",
			name: "Advertisement",
			activityCount: 1,
			activities: [
				{
					id: "post",
					name: "Post",
					recordedBy: "agent",
					defaultPoints: null,
					loggedCount: 4,
					axes: [],
				},
			],
		});

		await expect(loaderOf(Activities)()).resolves.toEqual({
			catalogue: composed,
			unitEvents: null,
		});
	});
});

describe("/activities/categories", () => {
	it("reads the catalogue alone and hands it on unmapped", async () => {
		await expect(loaderOf(Categories)()).resolves.toBe(composed);
		expect(calls).toEqual([["catalogue", undefined]]);
	});

	it("names its tab Categories", () => {
		expect(Categories.options.head?.({} as never)).toEqual({
			meta: [{ title: `Categories · ${unit.name}` }],
		});
	});
});
