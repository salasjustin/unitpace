import { describe, expect, it } from "vitest";
import { helperChoices, unitAlphabet } from "./helper-choices";
import type { TeamMember, UnitTeam } from "./members";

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

const mia = member({ id: "s3", name: "Mia Tan", agentCode: "70106921" });
const karina = member({
	id: "s2",
	name: "Karina Villamor",
	agentCode: "70106412",
	directs: [mia],
});
const teresita = member({
	id: "s1",
	name: "Teresita Fajardo",
	agentCode: "70106114",
	directs: [karina],
});

const unit = (over: Partial<UnitTeam> = {}): UnitTeam => ({
	directs: [teresita],
	manager: { name: "Josefa Ramos", agentCode: "70100100" },
	...over,
});

describe("helperChoices", () => {
	it("offers the unit by name, the um among it rather than ahead of it", () => {
		// the tree's own walk would put Teresita's directs between her and the um's other seats
		expect(helperChoices(unit(), "70106921")).toEqual([
			{ agentCode: "70100100", name: "Josefa Ramos" },
			{ agentCode: "70106412", name: "Karina Villamor" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
		]);
	});

	it("offers no inactive agent, but everyone under one", () => {
		const inactive = { ...karina, inactiveSince: "2026-12-01" };
		const team = unit({ directs: [{ ...teresita, directs: [inactive] }] });

		expect(
			helperChoices(team, "70100999").map((choice) => choice.name),
		).toEqual(["Josefa Ramos", "Mia Tan", "Teresita Fajardo"]);
	});

	it("leaves the agent themselves out, since nobody helps themselves", () => {
		expect(
			helperChoices(unit(), "70106412").map((choice) => choice.name),
		).toEqual(["Josefa Ramos", "Mia Tan", "Teresita Fajardo"]);
		// and the um asking is the um off their own list
		expect(
			helperChoices(unit(), "70100100").map((choice) => choice.name),
		).toEqual(["Karina Villamor", "Mia Tan", "Teresita Fajardo"]);
	});

	it("offers the unit alone where no seat carries the um role", () => {
		expect(
			helperChoices(unit({ manager: null }), "70106114").map(
				(choice) => choice.agentCode,
			),
		).toEqual(["70106412", "70106921"]);
	});
});

describe("unitAlphabet", () => {
	it("keeps the whole unit, the um among it and nobody filtered out", () => {
		expect(unitAlphabet(unit())).toEqual([
			{ agentCode: "70100100", name: "Josefa Ramos" },
			{ agentCode: "70106412", name: "Karina Villamor" },
			{ agentCode: "70106921", name: "Mia Tan" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
		]);
	});

	it("leaves a delisted agent out, and keeps everyone under one", () => {
		const delisted = { ...karina, delistedOn: "2026-09-01" };
		expect(
			unitAlphabet(unit({ directs: [{ ...teresita, directs: [delisted] }] })),
		).toEqual([
			{ agentCode: "70100100", name: "Josefa Ramos" },
			{ agentCode: "70106921", name: "Mia Tan" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
		]);
	});
});
