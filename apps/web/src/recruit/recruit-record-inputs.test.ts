import { describe, expect, it } from "vitest";
import {
	setRecruitAgentCodeInput,
	setRecruitExamRouteInput,
	tickRecruitItemInput,
} from "./recruit-record-inputs";

const RECRUIT = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

describe("tickRecruitItemInput", () => {
	const tick = (fields: Record<string, unknown>) =>
		tickRecruitItemInput.safeParse({
			recruitId: RECRUIT,
			itemId: "exam-fee",
			...fields,
		});

	it("takes a payment's date and its receipt number, trimmed", () => {
		expect(
			tick({ doneOn: "2026-04-11", receiptNumber: " 0041187 " }).data,
		).toEqual({
			recruitId: RECRUIT,
			itemId: "exam-fee",
			doneOn: "2026-04-11",
			receiptNumber: "0041187",
		});
	});

	it("reads a blank receipt number as none, for the write to ask for by kind", () => {
		expect(tick({ receiptNumber: "   " }).data?.receiptNumber).toBeUndefined();
	});

	it("holds a receipt number to 40 characters", () => {
		expect(tick({ receiptNumber: "9".repeat(40) }).success).toBe(true);
		expect(tick({ receiptNumber: "9".repeat(41) }).success).toBe(false);
	});

	it("refuses a date that is not a calendar day", () => {
		expect(tick({ doneOn: "2026-02-30" }).success).toBe(false);
		expect(tick({ doneOn: "11/04/2026" }).success).toBe(false);
	});
});

describe("setRecruitExamRouteInput", () => {
	it("takes one of the four routes, or none", () => {
		expect(
			setRecruitExamRouteInput.safeParse({
				recruitId: RECRUIT,
				route: "ic-offsite",
			}).success,
		).toBe(true);
		expect(
			setRecruitExamRouteInput.safeParse({ recruitId: RECRUIT, route: null })
				.success,
		).toBe(true);
		expect(
			setRecruitExamRouteInput.safeParse({
				recruitId: RECRUIT,
				route: "ic-online-2",
			}).success,
		).toBe(false);
	});
});

describe("setRecruitAgentCodeInput", () => {
	it("takes a code trimmed, or none", () => {
		expect(
			setRecruitAgentCodeInput.parse({
				recruitId: RECRUIT,
				agentCode: " 71009999 ",
			}),
		).toEqual({ recruitId: RECRUIT, agentCode: "71009999" });
		expect(
			setRecruitAgentCodeInput.parse({ recruitId: RECRUIT, agentCode: null }),
		).toEqual({ recruitId: RECRUIT, agentCode: null });
	});

	it("refuses a name typed where the code goes", () => {
		expect(
			setRecruitAgentCodeInput.safeParse({
				recruitId: RECRUIT,
				agentCode: "Jun Dela Pena",
			}).success,
		).toBe(false);
	});
});
