import { describe, expect, it } from "vitest";
import { wouldCycle } from "./tree";

describe("wouldCycle", () => {
	it("refuses an agent reporting to themselves", () => {
		expect(wouldCycle(new Map([["a", null]]), "a", "a")).toBe(true);
	});

	it("allows a new edge under an unrelated node", () => {
		const edges = new Map([
			["a", null],
			["b", "a"],
			["c", null],
		]);
		expect(wouldCycle(edges, "c", "b")).toBe(false);
	});

	it("refuses a parent that sits in the agent's own downline", () => {
		const chain = new Map([
			["a", null],
			["b", "a"],
			["c", "b"],
		]);
		expect(wouldCycle(chain, "a", "c")).toBe(true);
		expect(wouldCycle(chain, "b", "c")).toBe(true);
	});

	it("allows re-parenting onto an ancestor", () => {
		const chain = new Map([
			["a", null],
			["b", "a"],
			["c", "b"],
		]);
		expect(wouldCycle(chain, "c", "a")).toBe(false);
	});

	it("allows cutting the edge to a root", () => {
		expect(wouldCycle(new Map([["b", "a"]]), "b", null)).toBe(false);
	});

	it("treats a parent code with no row of its own as a root", () => {
		expect(wouldCycle(new Map([["b", null]]), "b", "unknown")).toBe(false);
	});

	it("refuses every move that walks into a loop already stored", () => {
		const looped = new Map([
			["x", "y"],
			["y", "x"],
			["z", null],
		]);
		expect(wouldCycle(looped, "z", "x")).toBe(true);
	});
});
