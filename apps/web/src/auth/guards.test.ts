import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import type { SeatRole } from "@/db/schema";
import {
	enterArea,
	enterRecruitArea,
	forwardSignedIn,
	guardArea,
	homePath,
	isUmOnlyRefusal,
} from "./guards";

const as = (role: SeatRole) => ({ seat: { role } });
const recruit = { recruit: { id: "recruit-1" } };

describe("guardArea", () => {
	it("sends a signed-out visitor to sign in from either area", () => {
		expect(guardArea("agent", null)).toEqual({ redirectTo: "/sign-in" });
		expect(guardArea("um", null)).toEqual({ redirectTo: "/sign-in" });
	});

	it("opens the agent area to every role", () => {
		for (const role of ["agent", "um", "admin"] as const) {
			expect(guardArea("agent", as(role))).toEqual({ signedIn: as(role) });
		}
	});

	it("opens the um area to the um and the admin", () => {
		expect(guardArea("um", as("um"))).toEqual({ signedIn: as("um") });
		expect(guardArea("um", as("admin"))).toEqual({ signedIn: as("admin") });
	});

	it("refuses an agent the um area without redirecting", () => {
		expect(guardArea("um", as("agent"))).toEqual({ refused: "um-only" });
	});
});

describe("enterArea at the site root", () => {
	it("redirects a visitor with no seat to sign in, from either area", () => {
		for (const area of ["agent", "um"] as const) {
			const thrown = catchThrown(() => enterArea(area, null));
			expect(isRedirect(thrown) && thrown.options.to).toBe("/sign-in");
		}
	});

	it("lets the um and the admin in", () => {
		expect(enterArea("um", as("um"))).toEqual(as("um"));
		expect(enterArea("um", as("admin"))).toEqual(as("admin"));
	});

	it("throws the um-only refusal at an agent instead of redirecting", () => {
		const thrown = catchThrown(() => enterArea("um", as("agent")));
		expect(isRedirect(thrown)).toBe(false);
		expect(isUmOnlyRefusal(thrown)).toBe(true);
	});
});

describe("homePath after sign-in", () => {
	it("sends a signed-out visitor to sign in", () => {
		expect(homePath(null)).toBe("/sign-in");
	});

	it("sends an agent to the agent home", () => {
		expect(homePath(as("agent"))).toBe("/agent");
	});

	it("sends the um and the admin to the site root", () => {
		expect(homePath(as("um"))).toBe("/");
		expect(homePath(as("admin"))).toBe("/");
	});

	it("sends a recruit to the recruit home", () => {
		expect(homePath(recruit)).toBe("/recruit");
	});
});

describe("enterRecruitArea", () => {
	const noSeat = async () => null;

	it("lets a recruit in", async () => {
		await expect(enterRecruitArea(recruit, noSeat)).resolves.toEqual(recruit);
	});

	it("sends a seat to its own home instead", async () => {
		for (const [role, home] of [
			["agent", "/agent"],
			["um", "/"],
			["admin", "/"],
		] as const) {
			const thrown = await enterRecruitArea(null, async () => as(role)).catch(
				(error: unknown) => error,
			);
			expect(isRedirect(thrown) && thrown.options.to).toBe(home);
		}
	});

	it("sends a signed-out visitor to sign in", async () => {
		const thrown = await enterRecruitArea(null, noSeat).catch(
			(error: unknown) => error,
		);
		expect(isRedirect(thrown) && thrown.options.to).toBe("/sign-in");
	});
});

describe("forwardSignedIn at sign-in", () => {
	it("forwards a signed-in seat or recruit to their own home", () => {
		for (const [signedIn, home] of [
			[as("agent"), "/agent"],
			[as("um"), "/"],
			[recruit, "/recruit"],
		] as const) {
			const thrown = catchThrown(() => forwardSignedIn(signedIn));
			expect(isRedirect(thrown) && thrown.options.to).toBe(home);
		}
	});

	it("leaves a signed-out visitor on the form", () => {
		expect(forwardSignedIn(null)).toBeUndefined();
	});
});

function catchThrown(run: () => unknown) {
	try {
		run();
	} catch (thrown) {
		return thrown;
	}
	throw new Error("expected a throw");
}
