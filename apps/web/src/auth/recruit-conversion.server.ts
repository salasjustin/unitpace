import { and, eq, inArray } from "drizzle-orm";
import {
	type ComposeAs,
	refuseSeat,
	type SeatRefusal,
} from "@/activity/compose-writes";
import type { Db } from "@/db/client";
import { agent, recruit, session, user } from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";

export interface ConvertRecruit extends ComposeAs {
	/** the recruit record's id */
	recruitId: string;
}

export type ConvertRecruitResult =
	| { ok: true; seatId: string }
	| SeatRefusal
	| { ok: false; reason: "unknown_recruit" }
	/** their sign-in is already a seat's: converted before */
	| { ok: false; reason: "already_a_seat" }
	/** no agent code typed, or the agent list import doesn't carry it yet: *date coded* not done */
	| { ok: false; reason: "not_coded" }
	/** never signed in, so the address on the sign-in is unproven */
	| { ok: false; reason: "not_signed_in" }
	/** added by hand, so there is no sign-in to make a seat of */
	| { ok: false; reason: "not_on_app" }
	/** another seat carries the code: somebody already in the unit */
	| { ok: false; reason: "code_on_a_seat" }
	/** the typed code moved between this read and the write: nothing written, a retry reads it afresh */
	| { ok: false; reason: "code_changed" };

/**
 * a coded recruit's own sign-in becomes an agent seat: same `user` row, email and sign-in. their
 * recruit record and its items stay, so the funnel and their inviter keep counting them
 */
export async function convertRecruitToAgent(
	db: Db,
	{ actor, recruitId }: ConvertRecruit,
): Promise<ConvertRecruitResult> {
	const refused = refuseSeat(actor);
	if (refused) return refused;
	const [target] = await db
		.select({
			userId: recruit.userId,
			role: user.role,
			signedIn: user.emailVerified,
			agentCode: recruit.agentCode,
			codedOn: agent.appointmentDate,
		})
		.from(recruit)
		.leftJoin(user, eq(user.id, recruit.userId))
		.leftJoin(agent, eq(agent.agentCode, recruit.agentCode))
		.where(eq(recruit.id, recruitId))
		.limit(1);
	if (target === undefined) return { ok: false, reason: "unknown_recruit" };
	if (target.userId === null) return { ok: false, reason: "not_on_app" };
	if (target.role !== "recruit") return { ok: false, reason: "already_a_seat" };
	if (!target.signedIn) return { ok: false, reason: "not_signed_in" };
	if (target.agentCode === null || target.codedOn === null) {
		return { ok: false, reason: "not_coded" };
	}
	const seatId = target.userId;
	// the sign-in, only while its record still carries the code read above
	const stillCoded = db
		.select({ userId: recruit.userId })
		.from(recruit)
		.where(
			and(
				eq(recruit.id, recruitId),
				eq(recruit.userId, seatId),
				eq(recruit.agentCode, target.agentCode),
			),
		);
	try {
		// no ensureAgentRow, unlike an invite: a non-null codedOn was read off the agent row
		const [converted] = await db.batch([
			db
				.update(user)
				.set({
					role: "agent",
					agentCode: target.agentCode,
					status: "active",
					updatedAt: new Date(),
				})
				.where(and(eq(user.id, seatId), inArray(user.id, stillCoded)))
				.returning({ id: user.id }),
			db.delete(session).where(inArray(session.userId, stillCoded)),
		]);
		if (converted.length === 0) return { ok: false, reason: "code_changed" };
	} catch (error) {
		// `user.agent_code` is unique: a seat holding the code, invited after it was typed on the
		// recruit or in a race with this, refuses the batch whole
		if (isUniqueViolation(error)) {
			return { ok: false, reason: "code_on_a_seat" };
		}
		throw error;
	}
	return { ok: true, seatId };
}
