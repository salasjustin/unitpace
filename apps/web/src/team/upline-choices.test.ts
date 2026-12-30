import { describe, expect, it } from "vitest";
import type { TeamMember } from "./members";
import { uplineChoices } from "./upline-choices";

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

describe("uplineChoices", () => {
	it("offers the top of the unit, then the unit depth first", () => {
		expect(uplineChoices([teresita])).toEqual([
			{ agentCode: "", name: "Top of the unit" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
			{ agentCode: "70106412", name: "Karina Villamor" },
			{ agentCode: "70106921", name: "Mia Tan" },
		]);
	});

	it("offers no delisted agent, but everyone under one", () => {
		const delisted = { ...karina, delistedOn: "2026-09-01" };
		expect(uplineChoices([{ ...teresita, directs: [delisted] }])).toEqual([
			{ agentCode: "", name: "Top of the unit" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
			{ agentCode: "70106921", name: "Mia Tan" },
		]);
	});

	it("offers no inactive agent, but everyone under one", () => {
		const inactive = { ...karina, inactiveSince: "2026-12-01" };
		expect(uplineChoices([{ ...teresita, directs: [inactive] }])).toEqual([
			{ agentCode: "", name: "Top of the unit" },
			{ agentCode: "70106114", name: "Teresita Fajardo" },
			{ agentCode: "70106921", name: "Mia Tan" },
		]);
	});
});
