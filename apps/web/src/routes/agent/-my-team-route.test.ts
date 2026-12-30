import { describe, expect, it, vi } from "vitest";
import type { MyTeam } from "@/team/my-team.server";
import { Route } from "./my-team";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { myTeam, getMyTeam } = vi.hoisted(() => {
	const myTeam = {
		me: {
			id: "s1",
			name: "Teresita Fajardo",
			agentCode: "70106114",
			status: "active",
			joined: "2026-03-02",
			invitedOn: null,
			delistedOn: null,
			inactiveSince: null,
			directs: [],
		},
		downline: 0,
	} satisfies MyTeam;
	return { myTeam, getMyTeam: async () => myTeam };
});
vi.mock("@/team/my-team.functions", () => ({ getMyTeam }));

describe("/agent/my-team", () => {
	it("hands the screen the subtree the read returned, unmapped", async () => {
		const { loader } = Route.options;
		if (typeof loader !== "function") throw new Error("expected a loader fn");

		await expect(loader({} as never)).resolves.toBe(myTeam);
	});
});
