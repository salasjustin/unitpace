import { sql } from "drizzle-orm";
import type { Db } from "./client";
import { agent, user } from "./schema";

/**
 * the agency-side row an agent code's daily logs point at. idempotent, so a code set on a seat
 * after the invite backfills through the same call. `reports_to` stays null — the tree is set by
 * hand (spec/domain.md §4, Tree, leaders, promotion).
 *
 * an appointment date given is the invite's answer for the code and replaces whatever the row
 * held; without one the call only makes sure the row is there
 */
export function ensureAgentRow(
	db: Db,
	agentCode: string,
	appointmentDate?: string,
) {
	const row = db.insert(agent).values({ agentCode, appointmentDate });
	return appointmentDate === undefined
		? row.onConflictDoNothing()
		: row.onConflictDoUpdate({
				target: agent.agentCode,
				set: { appointmentDate: sql`excluded.appointment_date` },
			});
}

/**
 * the same for several codes at once, as one statement rather than one per agent: a unit event
 * ticking a room writes for everyone present, and d1 counts queries per invocation
 */
export const ensureAgentRows = (db: Db, agentCodes: readonly string[]) =>
	db
		.insert(agent)
		.values(agentCodes.map((agentCode) => ({ agentCode })))
		.onConflictDoNothing();

/**
 * what to call an agent: a seated agent's name lives on the seat, the roster row names only a code
 * with no seat. read it with `user` left-joined on `user.agent_code` — unique, so no row doubles
 */
export const agentDisplayName = sql<
	string | null
>`coalesce(${user.name}, ${agent.name})`;
