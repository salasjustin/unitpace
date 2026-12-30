import { expect, it } from "vitest";
import {
	countBelow,
	delistedHidden,
	findMember,
	inactiveList,
	inForce,
	nextSort,
	notDelisted,
	parentOf,
	sortedTree,
	type TeamMember,
	withoutInactive,
} from "./members";

const member = (
	over: Partial<TeamMember> & { id: string; name: string },
): TeamMember => ({
	agentCode: "70100001",
	status: "active",
	joined: "2024-01-15",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: null,
	directs: [],
	...over,
});

it("counts no delisted agent as manpower, but everyone under one", () => {
	const mia = member({ id: "s3", name: "Mia Tan" });
	const karina = member({
		id: "s2",
		name: "Karina Villamor",
		delistedOn: "2026-09-01",
		directs: [mia],
	});
	const teresita = member({
		id: "s1",
		name: "Teresita Fajardo",
		directs: [karina],
	});

	expect(countBelow(teresita)).toBe(1);
});

it("hands a hidden delisted agent's recruits to the um, subtrees and all, at any depth", () => {
	const leo = member({ id: "s6", name: "Leo Santos" });
	const cris = member({ id: "s8", name: "Cris Lim" });
	const ben = member({
		id: "s7",
		name: "Ben Ocampo",
		delistedOn: "2026-08-01",
		directs: [cris],
	});
	const ana = member({ id: "s5", name: "Ana Cruz", directs: [ben] });
	const mia = member({ id: "s4", name: "Mia Tan", directs: [leo] });
	const karina = member({
		id: "s3",
		name: "Karina Villamor",
		delistedOn: "2026-09-01",
		directs: [ana, mia],
	});
	const dan = member({ id: "s2", name: "Dan Reyes" });
	const teresita = member({
		id: "s1",
		name: "Teresita Fajardo",
		directs: [dan, karina],
	});

	expect(delistedHidden([teresita])).toEqual([
		{ ...ana, directs: [] },
		cris,
		mia,
		{ ...teresita, directs: [dan] },
	]);
});

it("counts no inactive agent as manpower, but everyone under one", () => {
	const mia = member({ id: "s3", name: "Mia Tan" });
	const karina = member({
		id: "s2",
		name: "Karina Villamor",
		inactiveSince: "2026-12-01",
		directs: [mia],
	});
	const teresita = member({
		id: "s1",
		name: "Teresita Fajardo",
		directs: [karina],
	});

	expect(countBelow(teresita)).toBe(1);
});

it("draws an inactive agent's directs under their own upline, at any depth", () => {
	const cris = member({ id: "s8", name: "Cris Lim", agentCode: "70100008" });
	const ben = member({
		id: "s7",
		name: "Ben Ocampo",
		agentCode: "70100007",
		inactiveSince: "2026-12-01",
		directs: [cris],
	});
	const ana = member({
		id: "s5",
		name: "Ana Cruz",
		agentCode: "70100005",
		directs: [ben],
	});
	const teresita = member({
		id: "s1",
		name: "Teresita Fajardo",
		agentCode: "70100001",
		directs: [ana],
	});

	expect(withoutInactive([teresita])).toEqual([
		{ ...teresita, directs: [{ ...ana, directs: [cris] }] },
	]);
	expect(inForce([teresita])).toEqual(withoutInactive([teresita]));
	// the agent's own page still finds them
	expect(findMember(notDelisted([teresita]), "70100007")?.name).toBe(
		"Ben Ocampo",
	);
	// and the active tree no longer holds them
	expect(findMember(inForce([teresita]), "70100007")).toBeNull();
});

it("lists inactive agents newest tag first and leaves a delisted one to Show delisted", () => {
	const old = member({ id: "a", name: "Old Tag", inactiveSince: "2026-10-02" });
	const recent = member({
		id: "b",
		name: "Recent Tag",
		inactiveSince: "2026-11-28",
	});
	const gone = member({
		id: "c",
		name: "Gone",
		inactiveSince: "2026-11-30",
		delistedOn: "2026-12-01",
	});
	const lead = member({ id: "d", name: "Lead", directs: [old, gone] });

	expect(inactiveList([lead, recent]).map((m) => m.name)).toEqual([
		"Recent Tag",
		"Old Tag",
	]);
});

const dated = (
	id: string,
	name: string,
	joined: string | null,
	directs: TeamMember[] = [],
) => member({ id, name, joined, directs });

it("sorts each level among its own siblings on Joined, undated last either way", () => {
	const young = dated("y", "Young", "2025-03-01");
	const elder = dated("e", "Elder", "2021-03-01");
	const undated = dated("u", "Undated", null);
	const lead = dated("l", "Lead", "2019-01-01", [young, undated, elder]);
	const newcomer = dated("n", "Newcomer", "2026-06-01");

	const asc = sortedTree([newcomer, lead], "joined", "asc");
	expect(asc.map((m) => m.name)).toEqual(["Lead", "Newcomer"]);
	expect(asc[0]?.directs.map((m) => m.name)).toEqual([
		"Elder",
		"Young",
		"Undated",
	]);

	const desc = sortedTree([newcomer, lead], "joined", "desc");
	expect(desc.map((m) => m.name)).toEqual(["Newcomer", "Lead"]);
	expect(desc[0]?.directs).toEqual([]);
	expect(desc[1]?.directs.map((m) => m.name)).toEqual([
		"Young",
		"Elder",
		"Undated",
	]);
});

it("sorts each level on Manpower, ties keeping a to z", () => {
	const deep = dated("d", "Deep", "2020-01-01", [
		dated("d1", "Under One", "2022-01-01"),
		dated("d2", "Under Two", "2022-01-02"),
	]);
	const single = dated("s", "Single", "2020-01-01", [
		dated("s1", "Under Single", "2022-01-01"),
	]);
	const alone = dated("a", "Alone", "2020-01-01");
	const apart = dated("b", "Apart", "2020-01-01");

	expect(
		sortedTree([deep, single, apart, alone], "manpower", "desc").map(
			(m) => m.name,
		),
	).toEqual(["Deep", "Single", "Alone", "Apart"]);
	expect(
		sortedTree([deep, single, apart, alone], "manpower", "asc").map(
			(m) => m.name,
		),
	).toEqual(["Alone", "Apart", "Single", "Deep"]);
});

it("cycles a heading through ascending, descending and the default order", () => {
	const asc = nextSort(null, "joined");
	expect(asc).toEqual({ key: "joined", direction: "asc" });
	const desc = nextSort(asc, "joined");
	expect(desc).toEqual({ key: "joined", direction: "desc" });
	expect(nextSort(desc, "joined")).toBeNull();
	// another heading starts its own column from the top
	expect(nextSort(desc, "manpower")).toEqual({
		key: "manpower",
		direction: "asc",
	});
});

const um = { name: "Rhea Uy", agentCode: "70100000" };

it("names the upline the table draws a marked agent's directs under, past an inactive one", () => {
	const d = member({ id: "d", name: "Dina D", agentCode: "70100004" });
	const c = member({
		id: "c",
		name: "Carlo C",
		agentCode: "70100003",
		directs: [d],
	});
	const b = member({
		id: "b",
		name: "Bea B",
		agentCode: "70100002",
		inactiveSince: "2026-12-01",
		directs: [c],
	});
	const a = member({
		id: "a",
		name: "Abel A",
		agentCode: "70100001",
		directs: [b],
	});

	expect(parentOf({ directs: [a], manager: um }, "70100003")).toEqual({
		name: "Abel A",
	});
});

it("names the nearest active ancestor past a chain of inactive agents", () => {
	const d = member({ id: "d", name: "Dina D", agentCode: "70100005" });
	const c = member({
		id: "c",
		name: "Carlo C",
		agentCode: "70100004",
		directs: [d],
	});
	const b2 = member({
		id: "b2",
		name: "Bert B",
		agentCode: "70100003",
		inactiveSince: "2026-11-20",
		directs: [c],
	});
	const b1 = member({
		id: "b1",
		name: "Bea B",
		agentCode: "70100002",
		inactiveSince: "2026-12-01",
		directs: [b2],
	});
	const a = member({
		id: "a",
		name: "Abel A",
		agentCode: "70100001",
		directs: [b1],
	});

	expect(parentOf({ directs: [a], manager: um }, "70100004")).toEqual({
		name: "Abel A",
	});
});

it("names the um for a delisted upline while delisted agents are hidden, and the upline when shown", () => {
	const d = member({ id: "d", name: "Dina D", agentCode: "70100004" });
	const c = member({
		id: "c",
		name: "Carlo C",
		agentCode: "70100003",
		directs: [d],
	});
	const b = member({
		id: "b",
		name: "Bea B",
		agentCode: "70100002",
		delistedOn: "2026-09-01",
		directs: [c],
	});
	const a = member({
		id: "a",
		name: "Abel A",
		agentCode: "70100001",
		directs: [b],
	});
	const team = { directs: [a], manager: um };

	expect(parentOf(team, "70100003")).toEqual({ name: "Rhea Uy" });
	expect(parentOf(team, "70100003", { showDelisted: true })).toEqual({
		name: "Bea B",
	});
});
