import { describe, expect, it, vi } from "vitest";
import type { RecruitSessions } from "@/recruit/recruit-session.server";
import { Route } from "./update.dates";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const { sessions } = vi.hoisted(() => ({
	sessions: { upcoming: [], past: [], choices: [] } as RecruitSessions,
}));
vi.mock("@/recruit/recruit-session.functions", () => ({
	getRecruitSessions: async () => sessions,
	// the writes `-session-actions` reaches
	scheduleSession: vi.fn(),
	editSession: vi.fn(),
	cancelSession: vi.fn(),
	markAttendance: vi.fn(),
}));

const { loader } = Route.options;
if (typeof loader !== "function") throw new Error("expected a loader fn");

describe("/update/dates", () => {
	it("hands the screen the sessions it read, unmapped", async () => {
		await expect(loader({} as never)).resolves.toBe(sessions);
	});
});
