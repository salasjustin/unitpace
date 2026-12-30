import { describe, expect, it } from "vitest";
import {
	claimTokenInput,
	closeSeatInput,
	inviteInput,
	seatRefInput,
} from "./seat-inputs";

const agent = {
	name: "Ana Cruz",
	email: "ana@example.com",
	agentCode: "71000001",
	role: "agent",
};

function failedPaths(value: unknown) {
	const result = inviteInput.safeParse(value);
	return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
}

describe("inviteInput", () => {
	it("refuses an agent seat without an agent code", () => {
		expect(failedPaths({ ...agent, agentCode: " " })).toEqual(["agentCode"]);
	});

	it("keeps an agent code on the admin seat", () => {
		expect(inviteInput.parse({ ...agent, role: "admin" })).toMatchObject({
			role: "admin",
			agentCode: "71000001",
		});
	});

	it("refuses a um seat", () => {
		expect(failedPaths({ ...agent, role: "um" })).toEqual(["role"]);
	});

	it("reads a blank code on the admin seat as none", () => {
		expect(
			inviteInput.parse({ ...agent, role: "admin", agentCode: "" }),
		).toEqual({
			name: "Ana Cruz",
			email: "ana@example.com",
			agentCode: null,
			role: "admin",
		});
	});
});

describe("seatRefInput", () => {
	it("refuses an empty seat id", () => {
		expect(seatRefInput.safeParse({ seatId: "" }).success).toBe(false);
	});
});

describe("closeSeatInput", () => {
	it("takes a seat id without a termination date", () => {
		expect(closeSeatInput.parse({ seatId: "s1" })).toEqual({ seatId: "s1" });
	});

	it("refuses a termination date that is not a calendar date", () => {
		expect(
			closeSeatInput.safeParse({ seatId: "s1", terminationDate: "2026-13-01" })
				.success,
		).toBe(false);
	});
});

describe("claimTokenInput", () => {
	it("refuses an empty token", () => {
		expect(claimTokenInput.safeParse({ token: "" }).success).toBe(false);
	});
});
