import type { Db } from "@/db/client";
import { type HelperChoice, unitAlphabet } from "./helper-choices";
import { findMember } from "./members";
import { readUnitTeam } from "./team.server";

export interface UnitAgentFilter {
	/** the agents the um's filter offers, delisted ones left out */
	choices: HelperChoice[];
	/**
	 * the code a screen narrows to: the one asked for when the unit's table carries it, delisted
	 * included; null with none asked for, or one the table has never carried
	 */
	agent: string | null;
}

/** the um's agent filter over one screen: what it offers, and whether the code asked for holds */
export async function readUnitAgentFilter(
	db: Db,
	agent: string | undefined,
	today: string,
): Promise<UnitAgentFilter> {
	const team = await readUnitTeam(db, today);
	const known =
		agent !== undefined &&
		(team.manager?.agentCode === agent ||
			findMember(team.directs, agent) !== null);
	return { choices: unitAlphabet(team), agent: known ? agent : null };
}
