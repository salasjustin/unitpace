import { describe, expect, it } from "vitest";
import { isSeatRole, mayComposeCatalogue, mayManage } from "./seat-rules";

describe("mayManage", () => {
	it("lets the um manage agent and admin seats", () => {
		expect(mayManage("um", "agent")).toBe(true);
		expect(mayManage("um", "admin")).toBe(true);
	});

	it("lets the admin manage agent seats only", () => {
		expect(mayManage("admin", "agent")).toBe(true);
		expect(mayManage("admin", "admin")).toBe(false);
		expect(mayManage("admin", "um")).toBe(false);
	});

	it("leaves the um seat to the setup command", () => {
		expect(mayManage("um", "um")).toBe(false);
	});

	it("gives an agent no seat to manage", () => {
		expect(mayManage("agent", "agent")).toBe(false);
	});
});

describe("mayComposeCatalogue", () => {
	it("lets the um and the admin compose the unit's catalogue", () => {
		expect(mayComposeCatalogue("um")).toBe(true);
		expect(mayComposeCatalogue("admin")).toBe(true);
	});

	it("refuses an agent, who is paid in the points an activity mints", () => {
		expect(mayComposeCatalogue("agent")).toBe(false);
	});
});

describe("isSeatRole", () => {
	it("admits the three seat roles", () => {
		for (const role of ["um", "admin", "agent"]) {
			expect(isSeatRole(role)).toBe(true);
		}
	});

	it("admits nothing else, a recruit and an unknown role included", () => {
		for (const role of ["recruit", "owner", "", "toString"]) {
			expect(isSeatRole(role)).toBe(false);
		}
	});
});
