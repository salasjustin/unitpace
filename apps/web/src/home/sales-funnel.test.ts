import { expect, it } from "vitest";
import { loggedFunnel, NOTHING_LOGGED, salesFunnel } from "./sales-funnel";

const LOGGED = {
	approached: 400,
	presented: 100,
	closed: 40,
	submitted: 30,
} as const;

it("draws five steps in funnel order, the import's issued last", () => {
	expect(salesFunnel(LOGGED, 20).map((step) => step.step)).toEqual([
		"approached",
		"presented",
		"closed",
		"submitted",
		"issued",
	]);
});

it("reads each hop off the step above it, the first off nothing", () => {
	const steps = salesFunnel(LOGGED, 20);

	expect(steps.map((step) => step.count)).toEqual([400, 100, 40, 30, 20]);
	expect(steps.map((step) => step.conversionPercent)).toEqual([
		null,
		25,
		40,
		75,
		// the import's own hop: issued over what the unit submitted
		66.66666666666666,
	]);
});

it("leaves a hop off a step that counted nothing without a reading", () => {
	const steps = salesFunnel({ ...NOTHING_LOGGED, approached: 10 }, 0);

	// nobody presented off ten approaches, which is nought percent and readable
	expect(steps[1]?.conversionPercent).toBe(0);
	expect(steps[2]?.conversionPercent).toBeNull();
	expect(steps[4]?.conversionPercent).toBeNull();
});

it("reads the record's four steps with the weakest hop, earliest winning a tie", () => {
	const funnel = loggedFunnel({
		approached: 40,
		presented: 20,
		closed: 10,
		submitted: 8,
	});

	expect(funnel.steps.map((step) => step.step)).toEqual([
		"approached",
		"presented",
		"closed",
		"submitted",
	]);
	expect(funnel.steps.map((step) => step.conversionPercent)).toEqual([
		null,
		50,
		50,
		80,
	]);
	expect(funnel.weakestStep).toBe("presented");
});

it("marks no weakest hop where no hop has a reading", () => {
	expect(loggedFunnel(NOTHING_LOGGED).weakestStep).toBeNull();
	// nought off five approaches is a reading; the hops under it have none
	expect(loggedFunnel({ ...NOTHING_LOGGED, approached: 5 }).weakestStep).toBe(
		"presented",
	);
});
