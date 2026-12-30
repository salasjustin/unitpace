import type { Db } from "@/db/client";
import { countBelow, findMember, inForce, type TeamMember } from "./members";
import { readUnitTeam } from "./team.server";

export interface MyTeam {
	/** the leader themselves, with everyone under them already nested */
	me: TeamMember;
	/** everyone below them, at any depth */
	downline: number;
}

/**
 * one leader's own subtree (spec/product.md §4, Leader: My team). the unit is about a hundred, so
 * this narrows the unit-wide read rather than walking down from the leader in its own query.
 * read with every delisted agent out of the tree, so null for a delisted code as for one no live
 * seat carries, and null for the um too — they head the unit rather than sitting in it, so the
 * table holds no line for them
 */
export async function readMyTeam(
	db: Db,
	agentCode: string,
	today: string,
): Promise<MyTeam | null> {
	const team = await readUnitTeam(db, today);
	const me = findMember(inForce(team.directs), agentCode);
	if (!me) return null;
	return { me, downline: countBelow(me) };
}

/**
 * whether this seat has anyone under them, which is the whole of what makes an agent a leader
 * (decisions.md §Team & leader). an admin who doesn't sell carries no code and leads nobody
 */
export async function leadsTeam(
	db: Db,
	agentCode: string | null,
	today: string,
): Promise<boolean> {
	if (!agentCode) return false;
	const myTeam = await readMyTeam(db, agentCode, today);
	return myTeam !== null && myTeam.downline > 0;
}
