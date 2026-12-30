import { describe, expect, it } from "vitest";
import { checkDraft, coverageFinding } from "./draft-check";
import { agentList, issued, nap } from "./fixtures";
import { pairNeedsBothFiles } from "./format";

describe("what blocks Save", () => {
	it("refuses the Policies Issued slot while NAP is staged on its own", () => {
		expect(checkDraft({ NAP: nap() }).blocking).toEqual({
			POLICIES_ISSUED: pairNeedsBothFiles("POLICIES_ISSUED"),
		});
	});

	it("refuses the NAP slot while Policies Issued is staged on its own", () => {
		expect(checkDraft({ POLICIES_ISSUED: issued() }).blocking).toEqual({
			NAP: pairNeedsBothFiles("NAP"),
		});
	});

	it("refuses nothing once both halves of the pair are staged", () => {
		expect(
			checkDraft({ NAP: nap(), POLICIES_ISSUED: issued() }).blocking,
		).toEqual({});
	});

	it("refuses nothing for the agent list alone: there is no pair to speak of", () => {
		expect(checkDraft({ AGENT_LIST: agentList() }).blocking).toEqual({});
	});

	it("refuses nothing for a draft holding no reads at all", () => {
		expect(checkDraft({}).blocking).toEqual({});
	});
});

describe("what is only worth a look", () => {
	it("names the span the staged files share, and blocks nothing for it", () => {
		const { advisory, blocking } = checkDraft({
			NAP: nap({ coverage: { from: "2026-01-01", to: "2026-09-15" } }),
			POLICIES_ISSUED: issued({
				coverage: { from: "2026-02-01", to: "2026-09-11" },
			}),
		});

		expect(advisory).toEqual({
			differ: true,
			overlap: { from: "2026-02-01", to: "2026-09-11" },
		});
		expect(blocking).toEqual({});
	});

	it("reads one window as one window, however many files carry it", () => {
		const coverage = { from: "2026-01-01", to: "2026-09-15" };

		expect(
			checkDraft({
				NAP: nap({ coverage }),
				POLICIES_ISSUED: issued({ coverage }),
			}).advisory,
		).toEqual({ differ: false, overlap: coverage });
	});

	// the half a caller could mistake for a refusal, reachable on its own and answering the same
	it("is the same finding read through its own function", () => {
		const staged = { NAP: nap(), AGENT_LIST: agentList() };

		expect(coverageFinding(staged)).toEqual(checkDraft(staged).advisory);
	});
});
