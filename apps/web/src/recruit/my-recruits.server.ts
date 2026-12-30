import { and, eq, gte, isNull, min, or } from "drizzle-orm";
import type { CountingSeat } from "@/auth/seat";
import type { Db } from "@/db/client";
import {
	recruit,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { joinLinks } from "./join-link";
import { ensureJoinLink } from "./join-link.server";
import { type RecruitRow, readRecruits } from "./recruit-record.server";

/**
 * an agent's recruit counts once they have signed in, which verifies the address: until then it is
 * a claim anyone with the link could make, the agent included. one added by hand has no sign-in to
 * wait on, and is listed from the start
 */
const listedRecruitOf = (agentCode: string) =>
	and(
		eq(recruit.invitedBy, agentCode),
		or(eq(user.emailVerified, true), isNull(recruit.userId)),
	);

/** one row of the agent's Recruits page */
export interface MyRecruitRow extends RecruitRow {
	/** the step the recruit is on, and the day of its session still ahead if they are in one; null once every step is done */
	nowAt: { itemName: string; sessionOn: string | null } | null;
}

export interface MyRecruits {
	/** the agent's join link, to copy */
	joinUrl: string;
	/** what the agent's qr code encodes: the join link, marked as scanned */
	qrUrl: string;
	/** signed in or added by hand, newest sign-up first */
	recruits: MyRecruitRow[];
}

/**
 * the agent's Recruits page, making their join link's token on the first load. null for a seat with
 * no agent code, which has no link to share
 */
export async function readMyRecruitsAs(
	db: Db,
	seat: CountingSeat,
	today: string,
	/** the deployment's public origin, the one its sign-in emails link to */
	origin: string,
): Promise<MyRecruits | null> {
	if (seat.agentCode === null) return null;
	const [token, recruits, sessionOn] = await Promise.all([
		ensureJoinLink(db, seat.agentCode, today),
		readRecruits(db, listedRecruitOf(seat.agentCode)),
		upcomingSessionDays(db, seat.agentCode, today),
	]);
	return {
		...joinLinks(origin, token),
		recruits: recruits.map((row) => ({
			...row,
			nowAt: row.nextItem && {
				itemName: row.nextItem.name,
				sessionOn: sessionOn.get(`${row.id} ${row.nextItem.id}`) ?? null,
			},
		})),
	};
}

/** the soonest session today or later per recruit of the agent's and item, keyed `recruitId itemId` */
async function upcomingSessionDays(
	db: Db,
	agentCode: string,
	today: string,
): Promise<Map<string, string>> {
	const rows = await db
		.select({
			recruitId: recruitSessionMember.recruitId,
			itemId: recruitSession.itemId,
			heldOn: min(recruitSession.heldOn),
		})
		.from(recruitSessionMember)
		.innerJoin(
			recruitSession,
			eq(recruitSession.id, recruitSessionMember.sessionId),
		)
		.innerJoin(recruit, eq(recruit.id, recruitSessionMember.recruitId))
		.where(
			and(eq(recruit.invitedBy, agentCode), gte(recruitSession.heldOn, today)),
		)
		.groupBy(recruitSessionMember.recruitId, recruitSession.itemId);
	return new Map(
		rows.flatMap(({ recruitId, itemId, heldOn }) =>
			heldOn === null ? [] : [[`${recruitId} ${itemId}`, heldOn]],
		),
	);
}
