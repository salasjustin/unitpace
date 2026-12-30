import { expect, it } from "vitest";
import { updateNotice } from "./-update-notice";

it("names the month while any agent's rate is missing", () => {
	// read after the nav item's own label, which already says persistency
	expect(updateNotice({ count: 2, month: "2026-08" })).toBe(
		"not entered for August",
	);
});

it("draws nothing once every rate is entered", () => {
	expect(updateNotice({ count: 0, month: "2026-08" })).toBeUndefined();
});

it("draws nothing for a seat that got no reading", () => {
	expect(updateNotice(null)).toBeUndefined();
});
