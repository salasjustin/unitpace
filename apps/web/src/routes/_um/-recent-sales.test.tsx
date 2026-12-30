// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type {
	RecentSale,
	RecentSalesPage,
} from "@/carrier/issued-sales.server";
import { useRecentSales } from "./-recent-sales";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses a test
const server = vi.hoisted(() => ({ getRecentSales: vi.fn() }));
vi.mock("@/carrier/issued-sales.functions", () => server);

const sale = (date: string, api: number): RecentSale => ({
	date,
	agentName: "SANDOVAL, ALEX",
	planLabel: "PAA+",
	cases: 1,
	api,
});

const FIRST: RecentSalesPage = {
	rows: [sale("2026-09-12", 1_000)],
	next: { date: "2026-09-12", row: 40 },
};
const SECOND: RecentSalesPage = {
	rows: [sale("2026-09-02", 2_000)],
	next: null,
};

// `useServerFn` reads the router, and nothing else here needs one mounted
function mount(first: RecentSalesPage) {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	return renderHook(({ page }) => useRecentSales(page), {
		initialProps: { page: first },
		wrapper: ({ children }: { children: ReactNode }) => (
			<RouterContextProvider router={router}>{children}</RouterContextProvider>
		),
	});
}

beforeEach(() => {
	server.getRecentSales.mockReset();
});

it("starts on the page the loader read", () => {
	const { result } = mount(FIRST);

	expect(result.current.recentSales).toEqual(FIRST);
});

it("reads on from where the page ended and adds what it finds below", async () => {
	server.getRecentSales.mockResolvedValue(SECOND);
	const { result } = mount(FIRST);

	await act(() => result.current.onLoadMore());

	expect(server.getRecentSales).toHaveBeenCalledWith({
		data: { after: { date: "2026-09-12", row: 40 } },
	});
	expect(result.current.recentSales).toEqual({
		rows: [...FIRST.rows, ...SECOND.rows],
		next: null,
	});
});

it("reads the next page once for a second press while the first is still reading", async () => {
	server.getRecentSales.mockResolvedValue(SECOND);
	const { result } = mount(FIRST);

	await act(() =>
		Promise.all([result.current.onLoadMore(), result.current.onLoadMore()]),
	);

	expect(server.getRecentSales).toHaveBeenCalledTimes(1);
	expect(result.current.recentSales.rows).toHaveLength(2);
});

it("rejects a read that fails and keeps what was showing", async () => {
	server.getRecentSales.mockRejectedValue(new Error("offline"));
	const { result } = mount(FIRST);

	await expect(act(() => result.current.onLoadMore())).rejects.toThrow(
		"offline",
	);

	expect(result.current.recentSales).toEqual(FIRST);
});

it("starts over on the loader's page when the route reads again", async () => {
	server.getRecentSales.mockResolvedValue(SECOND);
	const { result, rerender } = mount(FIRST);
	await act(() => result.current.onLoadMore());

	const reread: RecentSalesPage = {
		rows: [sale("2026-09-14", 3_000)],
		next: null,
	};
	rerender({ page: reread });

	expect(result.current.recentSales).toEqual(reread);
});
