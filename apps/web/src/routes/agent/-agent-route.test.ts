import { describe, expect, it, vi } from "vitest";
import { Route } from "./route";

// the layout's endpoints resolve bindings `cloudflare:workers` refuses a test; only the area read
// reaches the loader, the guard being `beforeLoad`'s
const { area } = vi.hoisted(() => ({
	area: {
		value: { leadsTeam: false },
	},
}));
vi.mock("@/team/my-team.functions", () => ({
	getAgentArea: async () => area.value,
}));
vi.mock("@/auth/seats.functions", () => ({
	getSignedInSeat: async () => null,
}));

// a loader is a function or the object form; this one takes nothing off its context
const { loader } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");

describe("/agent", () => {
	it("hands the shell the leader view when people report to the seat", async () => {
		area.value = { leadsTeam: true };

		await expect(loader({} as never)).resolves.toMatchObject({
			view: "leader",
		});
	});

	it("keeps the agent view for a seat nobody reports to", async () => {
		area.value = { leadsTeam: false };

		await expect(loader({} as never)).resolves.toMatchObject({
			view: "agent",
		});
	});
});
