import { expect, it } from "vitest";
import { invitationInput } from "./invitation-inputs";

it("takes the token from the link's address", () => {
	expect(invitationInput.parse({ token: "q7Vd3kXw9fT2mLpA0bZrYs" })).toEqual({
		token: "q7Vd3kXw9fT2mLpA0bZrYs",
	});
});

it.each([
	["an agent code", "71000001"],
	["a token with a character outside base64url", "q7Vd3kXw9fT2mLpA0bZr/s"],
	["a token longer than any minted or seeded one", "a".repeat(65)],
])("refuses %s before it reaches the database", (_, token) => {
	expect(invitationInput.safeParse({ token }).success).toBe(false);
});

it("refuses a body naming the inviter by agent code", () => {
	expect(invitationInput.safeParse({ agentCode: "71000001" }).success).toBe(
		false,
	);
});
