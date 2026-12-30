import { describe, expect, it } from "vitest";
import { newJoinToken } from "@/recruit/join-link.server";
import { recruitSignUpInput } from "./recruit-inputs";

const typed = { name: "Lea Recto", email: "lea@example.com", via: "link" };

function failedPaths(value: unknown) {
	const result = recruitSignUpInput.safeParse(value);
	return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
}

describe("recruitSignUpInput", () => {
	it("takes a minted join token, and the demo seed's", () => {
		const minted = newJoinToken();

		expect(recruitSignUpInput.parse({ ...typed, link: minted }).link).toBe(
			minted,
		);
		expect(failedPaths({ ...typed, link: "demo-join-link-70100002" })).toEqual(
			[],
		);
	});

	it("refuses an agent code in place of the token", () => {
		expect(failedPaths({ ...typed, link: "71000001" })).toEqual(["link"]);
	});

	it("refuses a body naming the inviter by code, with no token", () => {
		expect(failedPaths({ ...typed, invitedBy: "71000001" })).toEqual(["link"]);
	});

	it("refuses a token carrying a character a path would escape", () => {
		expect(failedPaths({ ...typed, link: "demo-join-link/70100002" })).toEqual([
			"link",
		]);
	});
});
