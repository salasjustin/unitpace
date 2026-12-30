import { describe, expect, it } from "vitest";
import {
	inactiveChangeInput,
	reportsToChangeInput,
} from "./agent-detail-inputs";

describe("inactiveChangeInput", () => {
	it("trims the code and keeps the tag's direction", () => {
		expect(
			inactiveChangeInput.parse({ agentCode: " 70100005 ", inactive: false }),
		).toEqual({ agentCode: "70100005", inactive: false });
	});

	it("refuses a tag that is not a boolean", () => {
		expect(
			inactiveChangeInput.safeParse({ agentCode: "70100005", inactive: "true" })
				.success,
		).toBe(false);
	});

	it("refuses a code that is only whitespace", () => {
		expect(
			inactiveChangeInput.safeParse({ agentCode: "  ", inactive: true })
				.success,
		).toBe(false);
	});
});

describe("reportsToChangeInput", () => {
	it("reads an empty choice as the top of the unit", () => {
		expect(
			reportsToChangeInput.parse({ agentCode: "70100005", reportsTo: "  " }),
		).toEqual({ agentCode: "70100005", reportsTo: null });
	});

	it("keeps a trimmed upline code", () => {
		expect(
			reportsToChangeInput.parse({ agentCode: "70100005", reportsTo: " 701 " }),
		).toEqual({ agentCode: "70100005", reportsTo: "701" });
	});
});
