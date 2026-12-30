import { afterAll, describe, expect, it } from "vitest";
import { manilaDate } from "./manila-day";

const runnerZone = process.env.TZ;
afterAll(() => {
	process.env.TZ = runnerZone;
});

describe("manilaDate", () => {
	it("splits the day at midnight manila, not at midnight utc", () => {
		// manila runs eight hours ahead of utc
		expect(manilaDate(new Date("2026-09-18T15:59:00Z"))).toBe("2026-09-18");
		expect(manilaDate(new Date("2026-09-18T16:01:00Z"))).toBe("2026-09-19");
	});

	it("answers the same day whatever zone the caller's clock is set to", () => {
		const justPastMidnightManila = new Date("2026-09-18T16:01:00Z");
		const answers = ["UTC", "America/New_York", "Pacific/Kiritimati"].map(
			(zone) => {
				process.env.TZ = zone;
				return manilaDate(justPastMidnightManila);
			},
		);
		expect(answers).toEqual(["2026-09-19", "2026-09-19", "2026-09-19"]);
	});
});
