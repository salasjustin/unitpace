import { describe, expect, it, vi } from "vitest";
import type { MyClientsTab } from "@/challenge/challenge-clients.server";
import { Route } from "./clients.index";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { tab, getMyClients } = vi.hoisted(() => {
	const tab: MyClientsTab = {
		clients: [
			{
				id: "4b0c1e2f-8a7d-4c3b-9e15-6d2a7f0b3c48",
				alias: "Doc from the gym",
				occupation: "doctor",
				warmth: "warm",
				scheduledOn: "2026-09-25",
				status: "scheduled",
				movedOn: null,
			},
		],
		challenges: [],
		filter: null,
	};
	return { tab, getMyClients: vi.fn(async () => tab) };
});
vi.mock("@/clients/clients.functions", () => ({ getMyClients }));

const CHALLENGE = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

const load = (deps: { challenge?: string }) => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({ deps } as never);
};

describe("/agent/clients", () => {
	it("hands the screen the seat's own tab as the read returned it, unmapped", async () => {
		await expect(load({})).resolves.toBe(tab);
		expect(getMyClients).toHaveBeenLastCalledWith({ data: {} });
	});

	it("reads the list filtered to the challenge the url names", async () => {
		await load({ challenge: CHALLENGE });

		expect(getMyClients).toHaveBeenLastCalledWith({
			data: { challenge: CHALLENGE },
		});
	});

	it("reloads when the url names another challenge", () => {
		expect(
			Route.options.loaderDeps?.({ search: { challenge: CHALLENGE } } as never),
		).toEqual({ challenge: CHALLENGE });
	});

	it("names the screen in the browser tab the way the nav names it", () => {
		expect(Route.options.head?.({} as never)).toEqual({
			meta: [{ title: expect.stringContaining("Clients") }],
		});
	});
});
