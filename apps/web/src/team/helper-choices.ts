import { everyMember, isActive, type UnitTeam } from "./members";

/** one agent a picker offers by code and name: a practice meeting's helper, a unit event's attendee */
export interface HelperChoice {
	agentCode: string;
	name: string;
}

/**
 * the unit's own seats in force today, the um among them since a practice meeting is with the um or
 * with a senior agent, and no delisted agent. by name so a picker reads as one alphabet rather than
 * a walk of the tree.
 * the um's tick list takes this whole — every agent was in the room or was not
 */
export const unitAlphabet = (team: UnitTeam): HelperChoice[] =>
	[
		...(team.manager ? [team.manager] : []),
		...everyMember(team.directs)
			.filter(isActive)
			.map((member) => ({ agentCode: member.agentCode, name: member.name })),
	]
		// pinned locale: the order has to be the same in workerd, node and the browser
		.sort((one, other) => one.name.localeCompare(other.name, "en"));

/**
 * who the agent may tag as having helped: the alphabet above with the asking agent left out — the
 * credit would be theirs to mint, and the write refuses their own code anyway
 */
export const helperChoices = (
	team: UnitTeam,
	agentCode: string,
): HelperChoice[] =>
	unitAlphabet(team).filter((choice) => choice.agentCode !== agentCode);

/**
 * the one a client presentation can be made with: the um, or nobody when the unit has no um or the
 * asking agent is the um
 */
export const umChoice = (
	team: UnitTeam,
	agentCode: string,
): HelperChoice | null =>
	team.manager && team.manager.agentCode !== agentCode ? team.manager : null;
