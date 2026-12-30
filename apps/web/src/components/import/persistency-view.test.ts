import { expect, it } from "vitest";
import type { PersistencyLine } from "@/carrier/persistency.server";
import { persistencyRows } from "./persistency-view";

// the read arrives a to z by name
const entries: PersistencyLine[] = [
	{ agentCode: "70100011", name: "Gerald Ramos", rate: 95.1 },
	{ agentCode: "70100012", name: "Kristine Joy Pascual", rate: null },
	{ agentCode: "70100013", name: "Marites Santos", rate: 98.2 },
	{ agentCode: "70100014", name: "Rommel Dizon", rate: 88.3 },
];

const names = (rows: number[]) => rows.map((index) => entries[index]?.name);

it("keeps the read's a to z order by name, every agent drawn", () => {
	expect(names(persistencyRows(entries, "", "name"))).toEqual([
		"Gerald Ramos",
		"Kristine Joy Pascual",
		"Marites Santos",
		"Rommel Dizon",
	]);
});

it("orders by rate from the highest, with an agent who has none last", () => {
	expect(names(persistencyRows(entries, "", "rate"))).toEqual([
		"Marites Santos",
		"Gerald Ramos",
		"Rommel Dizon",
		"Kristine Joy Pascual",
	]);
});

it("finds an agent by any part of the name, in either case", () => {
	expect(names(persistencyRows(entries, " SANT", "name"))).toEqual([
		"Marites Santos",
	]);
	expect(names(persistencyRows(entries, "ri", "rate"))).toEqual([
		"Marites Santos",
		"Kristine Joy Pascual",
	]);
});

it("matches no one on a name nobody carries, and not on the agent code", () => {
	expect(persistencyRows(entries, "Reyes", "name")).toEqual([]);
	expect(persistencyRows(entries, "70100013", "name")).toEqual([]);
});

it("returns indexes into the month's entries, so a box keeps its own field", () => {
	expect(persistencyRows(entries, "rommel", "rate")).toEqual([3]);
});

it("keeps the read's name order between agents with the same rate, blank ones included", () => {
	const tied: PersistencyLine[] = [
		{ agentCode: "1", name: "Ana", rate: null },
		{ agentCode: "2", name: "Ben", rate: 90 },
		{ agentCode: "3", name: "Cris", rate: null },
		{ agentCode: "4", name: "Dan", rate: 90 },
	];

	expect(
		persistencyRows(tied, "", "rate").map((index) => tied[index]?.name),
	).toEqual(["Ben", "Dan", "Ana", "Cris"]);
});
