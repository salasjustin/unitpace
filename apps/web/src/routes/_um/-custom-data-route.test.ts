import { describe, expect, it, vi } from "vitest";
import type { OccupationSweep } from "@/activity/occupation-sweep.server";
import { Route } from "./update.custom-data";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { swept } = vi.hoisted(() => ({
	swept: { typed: [], list: [] } as OccupationSweep,
}));
vi.mock("@/activity/occupation-sweep.functions", () => ({
	getOccupationSweep: async () => swept,
}));

const { loader } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");

describe("/update/custom-data", () => {
	it("hands the screen the sweep it read, unmapped", async () => {
		swept.typed.push({ value: "Pharmacist", clientCount: 4 });
		swept.list.push({ id: "doctor", name: "doctor" });

		await expect(loader({} as never)).resolves.toEqual(swept);
	});
});
