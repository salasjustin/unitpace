import { describe, expect, it } from "vitest";
import type { NavItemId } from "@/components/app-shell/nav";
import { unit } from "@/unit";
import { pageTitle, screenTitle } from "./-page-title";

const everyScreen: NavItemId[] = [
	"home",
	"activity",
	"production",
	"my-team",
	"profile",
	"activities",
	"reports",
	"persistency",
	"requirements",
	"dates",
	"custom-data",
	"team",
	"sales",
	"recruitment",
	"challenges",
	"unit-production",
	"plans",
];

describe("screenTitle", () => {
	it("names the screen with the sidebar's own label", () => {
		expect(screenTitle("unit-production")).toBe(`Production · ${unit.name}`);
	});

	it("holds a label for every screen the nav names", () => {
		// the unit's name alone is the fallback, so a screen reaching it lost its nav entry
		for (const id of everyScreen) {
			expect(screenTitle(id)).not.toBe(unit.name);
		}
	});
});

describe("pageTitle", () => {
	it("takes a name the nav does not hold", () => {
		expect(pageTitle("Teresita Fajardo")).toBe(
			`Teresita Fajardo · ${unit.name}`,
		);
	});
});
