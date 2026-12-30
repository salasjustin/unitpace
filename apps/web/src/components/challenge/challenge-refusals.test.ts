import { expect, it } from "vitest";
import { challengeRefusal, refusalLine } from "./challenge-refusals";

it("words an inactive agent as a tag to untick, not a bare code", () => {
	expect(challengeRefusal({ ok: false, reason: "inactive_agent" })).toBe(
		"One of those agents is tagged inactive. Untick them and save again.",
	);
});

it("draws no line for a write that landed and the wording for one that did not", () => {
	expect(refusalLine({ ok: true })).toBeNull();
	expect(refusalLine({ ok: false, reason: "inactive_agent" })).toBe(
		"One of those agents is tagged inactive. Untick them and save again.",
	);
});
