import { inviterByLink } from "@/auth/recruits.server";
import type { Db } from "@/db/client";
import { unit } from "@/unit";

/** what a stranger opening an agent's join link is told: who invited them, and to which unit */
export interface Invitation {
	inviterName: string;
	unitName: string;
}

/**
 * public: anyone may ask with any token, so it answers only for the seat sign-up would credit —
 * `inviterByLink`, so the landing never invites to a sign-up that refuses the link — and carries
 * the name alone, never the agent code the token stands in for
 */
export async function readInvitation(
	db: Db,
	token: string,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<Invitation | null> {
	const inviter = await inviterByLink(db, token, today);
	return inviter ? { inviterName: inviter.name, unitName: unit.name } : null;
}
