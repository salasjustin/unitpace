import { describe, expect, it, vi } from "vitest";
import type { RecruitmentPage } from "@/home/activities.server";
import type { RecruitPage } from "@/recruit/recruit-record.server";
import { NoRecruit } from "./-no-recruit";
import { recruitmentSearch } from "./-search";
import { Route as RecruitRoute } from "./recruitment.$recruitId";
import { Route as RecruitmentRoute } from "./recruitment.index";

// the endpoints resolve the DB binding, which `cloudflare:workers` refuses to give a test
const { page, recruitment, getRecruit, getRecruitmentPage } = vi.hoisted(() => {
	const page = { id: "recruit-1", name: "Jun Dela Pena" } as RecruitPage;
	const recruitment = { date: "2026-09-16" } as RecruitmentPage;
	return {
		page,
		recruitment,
		getRecruit: vi.fn(async (): Promise<RecruitPage | null> => page),
		getRecruitmentPage: vi.fn(async (_input: unknown) => recruitment),
	};
});
vi.mock("@/home/activities.functions", () => ({ getRecruitmentPage }));
vi.mock("@/recruit/recruit-record.functions", () => ({
	getRecruit,
	// the page's writes, reached through its actions hook
	tickRecruitJourneyItem: vi.fn(),
	untickRecruitJourneyItem: vi.fn(),
	setRecruitRoute: vi.fn(),
	setRecruitCode: vi.fn(),
	makeRecruitAnAgent: vi.fn(),
	removeRecruitByHand: vi.fn(),
	linkRecruitToSignUp: vi.fn(),
	addRecruitByHand: vi.fn(),
}));

describe("/recruitment", () => {
	const { loader, loaderDeps } = RecruitmentRoute.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	/** the loader as the router runs it: handed what loaderDeps took off the validated search */
	const load = (search: Record<string, string> = {}) =>
		loader({
			deps: loaderDeps?.({
				search: recruitmentSearch.parse(search),
			} as never),
		} as never);

	it("reads the funnel over the month the url names, and nothing about the period", async () => {
		await load({ scope: "year", recruitMonth: "2026-04" });

		expect(getRecruitmentPage).toHaveBeenLastCalledWith({
			data: { recruitMonth: "2026-04", agent: undefined },
		});
	});

	it("reads the current month where the url names none", async () => {
		await load();

		expect(getRecruitmentPage).toHaveBeenLastCalledWith({
			data: { recruitMonth: undefined, agent: undefined },
		});
	});

	it("reads the page narrowed to an agent in the one call, and hands the screen what came back", async () => {
		getRecruitmentPage.mockClear();

		await expect(
			load({ recruitMonth: "2026-04", agent: "70106992" }),
		).resolves.toBe(recruitment);

		expect(getRecruitmentPage).toHaveBeenCalledTimes(1);
		expect(getRecruitmentPage).toHaveBeenLastCalledWith({
			data: { recruitMonth: "2026-04", agent: "70106992" },
		});
	});
});

describe("/recruitment/$recruitId", () => {
	const { loader } = RecruitRoute.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	const load = () => loader({ params: { recruitId: page.id } } as never);

	it("reads the recruit the address names, and hands the screen what came back", async () => {
		await expect(load()).resolves.toBe(page);
		expect(getRecruit).toHaveBeenCalledWith({ data: { recruitId: page.id } });
	});

	it("answers an id no recruit holds with a not found, not an empty page", async () => {
		getRecruit.mockResolvedValueOnce(null);

		await expect(load()).rejects.toMatchObject({ isNotFound: true });
	});

	it("draws that not found as its own screen, with the way back to the list", () => {
		expect(RecruitRoute.options.notFoundComponent).toBe(NoRecruit);
	});
});
