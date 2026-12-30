import { describe, expect, it, vi } from "vitest";
import type { ClientPage } from "@/clients/clients.server";
import { Route } from "./clients.$clientId";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { page, getMyClient } = vi.hoisted(() => {
	const page: ClientPage = {
		id: "4b0c1e2f-8a7d-4c3b-9e15-6d2a7f0b3c48",
		alias: "Doc from the gym",
		occupation: "Doctor",
		occupationId: "doctor",
		occupationOther: null,
		warmth: "warm",
		referrerAlias: "Kuya Ben",
		scheduledOn: "2026-09-10",
		status: "presented",
		moves: [
			{
				activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
				step: "presented",
				date: "2026-09-12",
				helpedBy: null,
				correctable: true,
			},
		],
		next: ["closed", "submitted"],
		occupations: [{ id: "doctor", name: "Doctor" }],
		um: null,
	};
	return { page, getMyClient: vi.fn(async () => page as ClientPage | null) };
});
vi.mock("@/clients/clients.functions", () => ({
	getMyClient,
	moveMyClient: vi.fn(),
	saveMyClientDetails: vi.fn(),
	correctMyClientMove: vi.fn(),
	removeMyClientMove: vi.fn(),
}));

const loader = () => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({ params: { clientId: page.id } } as never);
};

describe("/agent/clients/$clientId", () => {
	it("reads the client the address names, and hands the screen what came back", async () => {
		await expect(loader()).resolves.toBe(page);

		expect(getMyClient).toHaveBeenCalledWith({ data: { clientId: page.id } });
	});

	it("answers a client that is no client of the seat's with a not found, not an empty page", async () => {
		// the read is the owner's own, so another agent's id and a deleted one are the one answer
		getMyClient.mockResolvedValueOnce(null);

		await expect(loader()).rejects.toMatchObject({ isNotFound: true });
	});

	it("names the screen in the browser tab the way the nav names it, and never by the alias", () => {
		// the alias is the agent's own word for a person: it is on their screen, not in their history
		expect(Route.options.head?.({} as never)).toEqual({
			meta: [{ title: expect.stringContaining("Clients") }],
		});
	});
});
