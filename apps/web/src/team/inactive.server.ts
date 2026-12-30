import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agent, user } from "@/db/schema";

export interface InactiveChange {
	agentCode: string;
	/** true tags them inactive, false takes the tag off */
	inactive: boolean;
}

export type InactiveResult =
	| { ok: true; inactiveSince: string | null }
	| {
			ok: false;
			/** no such code, or the um, who heads the unit rather than sitting in it */
			reason: "unknown_agent" | "delisted_agent";
	  };

/**
 * tags an agent inactive from `today`, or takes the tag off (decisions.md §Team & leader, Inactive).
 * a tag already on keeps the day it was first set. nothing here touches the seat: an inactive agent
 * still signs in, and no write deletes or terminates anything
 */
export async function setInactive(
	db: Db,
	change: InactiveChange,
	today: string,
): Promise<InactiveResult> {
	const [row] = await db
		.select({
			terminationDate: agent.terminationDate,
			inactiveSince: agent.inactiveSince,
			role: user.role,
		})
		.from(agent)
		.leftJoin(user, eq(user.agentCode, agent.agentCode))
		.where(eq(agent.agentCode, change.agentCode))
		.limit(1);
	if (!row || row.role === "um") return { ok: false, reason: "unknown_agent" };

	if (!change.inactive) {
		await db
			.update(agent)
			.set({ inactiveSince: null })
			.where(eq(agent.agentCode, change.agentCode));
		return { ok: true, inactiveSince: null };
	}

	// the termination date is the last day in force, as the team screen reads it
	if (row.terminationDate !== null && row.terminationDate < today) {
		return { ok: false, reason: "delisted_agent" };
	}
	await db
		.update(agent)
		.set({ inactiveSince: today })
		.where(
			and(eq(agent.agentCode, change.agentCode), isNull(agent.inactiveSince)),
		);
	return { ok: true, inactiveSince: row.inactiveSince ?? today };
}
