import { describe, expect, it } from "vitest";
import {
	editRecruitSessionInput,
	markSessionAttendanceInput,
	scheduleRecruitSessionInput,
} from "./recruit-session-inputs";

const ELLA = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

describe("scheduleRecruitSessionInput", () => {
	const schedule = (fields: Record<string, unknown>) =>
		scheduleRecruitSessionInput.safeParse({
			itemId: "exam-sitting",
			heldOn: "2026-10-02",
			recruitIds: [ELLA],
			...fields,
		});

	it("takes a place trimmed, and reads a blank or missing one as none", () => {
		expect(schedule({ place: "  Makati " }).data?.place).toBe("Makati");
		expect(schedule({ place: "   " }).data?.place).toBeNull();
		expect(schedule({}).data?.place).toBeNull();
	});

	it("holds a place to 80 characters", () => {
		expect(schedule({ place: "M".repeat(80) }).success).toBe(true);
		expect(schedule({ place: "M".repeat(81) }).success).toBe(false);
	});

	it("takes a 24-hour start time, reading a blank or missing one as none", () => {
		expect(schedule({ startsAt: "14:00" }).data?.startsAt).toBe("14:00");
		expect(schedule({ startsAt: "00:30" }).data?.startsAt).toBe("00:30");
		expect(schedule({ startsAt: "" }).data?.startsAt).toBeNull();
		expect(schedule({}).data?.startsAt).toBeNull();
	});

	it("refuses a start time that is not hh:mm on a 24-hour clock", () => {
		for (const startsAt of ["24:00", "9:00", "14:60", "2:00 PM", "14:00:00"]) {
			expect(schedule({ startsAt }).success, startsAt).toBe(false);
		}
	});

	it("takes a meeting link trimmed, reading a blank or missing one as none", () => {
		expect(
			schedule({ meetingLink: " https://meet.example.test/abc " }).data
				?.meetingLink,
		).toBe("https://meet.example.test/abc");
		expect(
			schedule({ meetingLink: "http://zoom.example.test/j/1" }).data
				?.meetingLink,
		).toBe("http://zoom.example.test/j/1");
		expect(schedule({ meetingLink: "  " }).data?.meetingLink).toBeNull();
		expect(schedule({}).data?.meetingLink).toBeNull();
	});

	it("refuses a meeting link that is not an http or https url", () => {
		for (const meetingLink of [
			"meet.example.test/abc",
			"javascript:alert(1)",
			"ftp://files.example.test",
			`https://meet.example.test/${"a".repeat(500)}`,
		]) {
			expect(schedule({ meetingLink }).success, meetingLink).toBe(false);
		}
	});

	it("takes a day ahead, and refuses one that is not a calendar day", () => {
		expect(schedule({ heldOn: "2027-01-15" }).success).toBe(true);
		expect(schedule({ heldOn: "2026-02-30" }).success).toBe(false);
		expect(schedule({ heldOn: "02/10/2026" }).success).toBe(false);
	});

	it("asks for at least one recruit, and at most 40", () => {
		expect(schedule({ recruitIds: [] }).success).toBe(false);
		const forty = Array.from({ length: 40 }, (_, i) => `recruit-${i}`);
		expect(schedule({ recruitIds: forty }).success).toBe(true);
		expect(schedule({ recruitIds: [...forty, "recruit-40"] }).success).toBe(
			false,
		);
	});
});

describe("editRecruitSessionInput", () => {
	const edit = (fields: Record<string, unknown>) =>
		editRecruitSessionInput.safeParse({ sessionId: "session-1", ...fields });

	it("leaves a place it is not sent unchanged, and clears one sent blank", () => {
		expect(edit({ heldOn: "2026-10-09" }).data).toEqual({
			sessionId: "session-1",
			heldOn: "2026-10-09",
		});
		expect(edit({ place: " " }).data?.place).toBeNull();
		expect(edit({ place: null }).data?.place).toBeNull();
	});

	it("leaves a start time and link it is not sent unchanged, and clears ones sent blank", () => {
		expect(edit({})).toMatchObject({ data: { sessionId: "session-1" } });
		expect(edit({}).data).not.toHaveProperty("startsAt");
		expect(edit({}).data).not.toHaveProperty("meetingLink");
		expect(edit({ startsAt: "" }).data?.startsAt).toBeNull();
		expect(edit({ startsAt: null }).data?.startsAt).toBeNull();
		expect(edit({ meetingLink: " " }).data?.meetingLink).toBeNull();
		expect(edit({ startsAt: "25:00" }).success).toBe(false);
		expect(edit({ meetingLink: "javascript:alert(1)" }).success).toBe(false);
	});

	it("asks for at least one recruit when the batch is sent", () => {
		expect(edit({ recruitIds: [] }).success).toBe(false);
	});
});

describe("markSessionAttendanceInput", () => {
	it("takes nobody attending, and at most 40", () => {
		const mark = (attended: string[]) =>
			markSessionAttendanceInput.safeParse({ sessionId: "session-1", attended })
				.success;
		expect(mark([])).toBe(true);
		expect(mark(Array.from({ length: 41 }, (_, i) => `recruit-${i}`))).toBe(
			false,
		);
	});
});
