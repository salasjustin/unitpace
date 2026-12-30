import { expect, it } from "vitest";
import { standingsOf } from "./standings";

const member = (agentCode: string, name: string, points: number) => ({
	agentCode,
	name,
	points,
});

it("ranks points first then name, ties sharing a place and the next one skipping", () => {
	const { members } = standingsOf([
		member("C", "Cora", 20),
		member("B", "Bea", 50),
		member("D", "Dan", 50),
		member("A", "Ana", 10),
	]);
	expect(members.map((m) => [m.agentCode, m.place, m.crown, m.tied])).toEqual([
		["B", 1, 1, true],
		["D", 1, 1, true],
		["C", 3, 3, false],
		["A", 4, null, false],
	]);
});

it("crowns nobody on nothing, and a field on nothing totals nothing", () => {
	const { members, total } = standingsOf([
		member("A", "Ana", 0),
		member("B", "Bea", 0),
	]);
	expect(members.map((m) => [m.place, m.crown, m.tied])).toEqual([
		[1, null, true],
		[1, null, true],
	]);
	expect(total).toBe(0);
});

it("leaves a member on nothing uncrowned even when a crowned place is open", () => {
	const { members } = standingsOf([
		member("A", "Ana", 30),
		member("B", "Bea", 0),
	]);
	expect(members.map((m) => [m.agentCode, m.place, m.crown])).toEqual([
		["A", 1, 1],
		["B", 2, null],
	]);
});

it("totals the field", () => {
	const { total } = standingsOf([
		member("A", "Ana", 40),
		member("B", "Bea", 40),
		member("C", "Cora", 25),
	]);
	expect(total).toBe(105);
});
