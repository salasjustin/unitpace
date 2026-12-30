import { describe, expect, it } from "vitest";
import { addMyRecruitInput, addUnitRecruitInput } from "./off-app-inputs";

describe("addMyRecruitInput", () => {
	it("takes the name typed, trimmed", () => {
		expect(addMyRecruitInput.safeParse({ name: "  Rosa Lim " }).data).toEqual({
			name: "Rosa Lim",
		});
	});

	it("refuses a blank name, and one longer than a sign-up takes", () => {
		for (const name of ["   ", "x".repeat(121)]) {
			expect(addMyRecruitInput.safeParse({ name }).success).toBe(false);
		}
	});
});

describe("addUnitRecruitInput", () => {
	it("takes the name and the inviting agent's code, both trimmed", () => {
		expect(
			addUnitRecruitInput.safeParse({
				name: " Rosa Lim",
				invitedBy: "71000001 ",
			}).data,
		).toEqual({ name: "Rosa Lim", invitedBy: "71000001" });
	});

	it("refuses a blank name, and no inviting agent", () => {
		expect(
			addUnitRecruitInput.safeParse({ name: "", invitedBy: "71000001" })
				.success,
		).toBe(false);
		expect(addUnitRecruitInput.safeParse({ name: "Rosa Lim" }).success).toBe(
			false,
		);
	});
});
