import { expect, it } from "vitest";
import { BUILT_IN_FUNNELS } from "./funnels";

const recruitment = BUILT_IN_FUNNELS.find((each) => each.id === "recruitment");
const stageIds = recruitment?.steps.map((step) => step.id) ?? [];

// the eight groups of plan/activity-record/licensing.md §The shape this gives, off the unit's own sheet
it("declares the recruitment funnel as the sheet's eight groups, in its order", () => {
	expect(recruitment?.steps).toEqual([
		{ id: "career-preview", name: "Career preview", recordedBy: "person" },
		{ id: "application", name: "Application", recordedBy: "admin" },
		{ id: "exam", name: "Exam", recordedBy: "admin" },
		{ id: "mtm-debriefing", name: "MTM debriefing", recordedBy: "admin" },
		{ id: "btc", name: "BTC", recordedBy: "admin" },
		{ id: "licensing", name: "Licensing", recordedBy: "admin" },
		{ id: "rop-1", name: "ROP 1", recordedBy: "admin" },
		{ id: "coding", name: "Coding", recordedBy: "import" },
	]);
});

it("gives the btc and licensing payments a stage to belong to", () => {
	expect(stageIds).toEqual(expect.arrayContaining(["btc", "licensing"]));
});

it("keeps the sheet's in-group lines from standing as stages", () => {
	for (const line of [
		"tin-and-sss",
		"paid-examinee",
		"registered-examinee",
		"paid-mtm",
		"attended-mtm",
		"rop-1-registrant",
	]) {
		expect(stageIds).not.toContain(line);
	}
});
