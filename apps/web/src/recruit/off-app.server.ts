import {
	and,
	asc,
	eq,
	gte,
	inArray,
	isNull,
	lt,
	notExists,
	or,
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
	type ComposeAs,
	refuseSeat,
	type SeatRefusal,
} from "@/activity/compose-writes";
import type { Db } from "@/db/client";
import {
	agent,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
} from "@/db/schema";

/** the sign-up's own bookings, beside the off-app record's in one query */
const keptMember = alias(recruitSessionMember, "kept_member");
const keptSession = alias(recruitSession, "kept_session");

export type AddRecruitResult =
	| { ok: true; recruitId: string }
	/** a seat with no agent code has no recruits of its own */
	| { ok: false; reason: "no_agent_code" };

/** someone not on the app, added by an agent to their own recruits by name */
export async function addMyRecruit(
	db: Db,
	{ agentCode, name }: { agentCode: string | null; name: string },
	/** manila yyyy-mm-dd */
	today: string,
): Promise<AddRecruitResult> {
	if (agentCode === null) return { ok: false, reason: "no_agent_code" };
	return { ok: true, recruitId: await added(db, name, agentCode, today) };
}

export interface AddUnitRecruit extends ComposeAs {
	name: string;
	/** the inviting agent's code */
	invitedBy: string;
}

export type AddUnitRecruitResult =
	| { ok: true; recruitId: string }
	| SeatRefusal
	/** no agent row carries the code */
	| { ok: false; reason: "unknown_agent" }
	/** the agent's termination date has passed */
	| { ok: false; reason: "delisted_agent" };

/** someone not on the app, added by the um or admin with the agent who invited them */
export async function addUnitRecruit(
	db: Db,
	{ actor, name, invitedBy }: AddUnitRecruit,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<AddUnitRecruitResult> {
	const refused = refuseSeat(actor);
	if (refused) return refused;
	const [inviter] = await db
		.select({ terminationDate: agent.terminationDate })
		.from(agent)
		.where(eq(agent.agentCode, invitedBy))
		.limit(1);
	if (inviter === undefined) return { ok: false, reason: "unknown_agent" };
	// the termination date is the last day in force, as the team screen reads it
	if (inviter.terminationDate !== null && inviter.terminationDate < today) {
		return { ok: false, reason: "delisted_agent" };
	}
	return { ok: true, recruitId: await added(db, name, invitedBy, today) };
}

async function added(
	db: Db,
	name: string,
	invitedBy: string,
	today: string,
): Promise<string> {
	const id = crypto.randomUUID();
	await db
		.insert(recruit)
		.values({ id, name, invitedBy, via: "added", signedUpOn: today });
	return id;
}

export interface RemoveRecruit extends ComposeAs {
	recruitId: string;
}

export type RemoveRecruitResult =
	| { ok: true }
	| SeatRefusal
	| { ok: false; reason: "unknown_recruit" }
	/** holds a sign-in: a person's own record, not the unit's to delete */
	| { ok: false; reason: "on_app" }
	/** a step is done: history, which a removal would lose */
	| { ok: false; reason: "has_progress" };

/**
 * a record added by hand by mistake: only while it holds no sign-in and no step done. its place in a
 * session goes with it. the conditions sit on the delete itself, so a tick landing between a read
 * and the write can't be deleted with it
 */
export async function removeRecruit(
	db: Db,
	{ actor, recruitId }: RemoveRecruit,
): Promise<RemoveRecruitResult> {
	const refused = refuseSeat(actor);
	if (refused) return refused;
	const removed = await db
		.delete(recruit)
		.where(
			and(
				eq(recruit.id, recruitId),
				isNull(recruit.userId),
				notExists(
					db
						.select({ recruitId: recruitItem.recruitId })
						.from(recruitItem)
						.where(eq(recruitItem.recruitId, recruitId)),
				),
			),
		)
		.returning({ id: recruit.id });
	if (removed.length > 0) return { ok: true };
	const [held] = await db
		.select({ userId: recruit.userId })
		.from(recruit)
		.where(eq(recruit.id, recruitId))
		.limit(1);
	if (held === undefined) return { ok: false, reason: "unknown_recruit" };
	if (held.userId !== null) return { ok: false, reason: "on_app" };
	return { ok: false, reason: "has_progress" };
}

/** a record added by hand that a sign-up could be the same person as */
export interface SameAsChoice {
	id: string;
	name: string;
	/** manila yyyy-mm-dd the record was added */
	signedUpOn: string;
}

/**
 * the records added by hand for the agent who invited the recruit, for the um to say the sign-up is
 * one of them. none for a record added by hand itself, or an id no recruit holds
 */
export async function readSameAsChoices(
	db: Db,
	recruitId: string,
): Promise<SameAsChoice[]> {
	const [page] = await db
		.select({ userId: recruit.userId, invitedBy: recruit.invitedBy })
		.from(recruit)
		.where(eq(recruit.id, recruitId))
		.limit(1);
	if (page?.userId == null) return [];
	const rows = await db
		.select({
			id: recruit.id,
			name: recruit.name,
			signedUpOn: recruit.signedUpOn,
		})
		.from(recruit)
		.where(and(eq(recruit.invitedBy, page.invitedBy), isNull(recruit.userId)))
		.orderBy(asc(recruit.name));
	return rows.map((row) => ({ ...row, name: row.name ?? "" }));
}

export interface LinkRecruit extends ComposeAs {
	/** the recruit who signed up, whose record survives */
	signUpId: string;
	/** the record added by hand for the same person, which goes */
	offAppId: string;
}

export type LinkRecruitResult =
	| { ok: true }
	| SeatRefusal
	| { ok: false; reason: "unknown_recruit" }
	/** the two were invited by different agents, so they are not one person's two records */
	| { ok: false; reason: "different_inviter" }
	/** the record to keep holds no sign-in */
	| { ok: false; reason: "sign_up_off_app" }
	/** the record to fold in holds a sign-in of its own */
	| { ok: false; reason: "not_off_app" };

/**
 * one person's two records made one: the sign-up's survives and takes the other's history. a step
 * both hold keeps the earlier day, with that record's route and receipt; a session either is in
 * holds the sign-up, except one still ahead on an item the sign-up is already booked for ahead,
 * where the sign-up's booking stands; a route or code the sign-up lacks is the other's. then the
 * other goes, all in one batch
 */
export async function linkRecruit(
	db: Db,
	{ actor, signUpId, offAppId }: LinkRecruit,
	/** manila yyyy-mm-dd: a session on it or after is still ahead */
	today: string,
): Promise<LinkRecruitResult> {
	const refused = refuseSeat(actor);
	if (refused) return refused;
	const rows = await db
		.select({
			id: recruit.id,
			userId: recruit.userId,
			invitedBy: recruit.invitedBy,
			examRoute: recruit.examRoute,
			agentCode: recruit.agentCode,
		})
		.from(recruit)
		.where(inArray(recruit.id, [signUpId, offAppId]));
	const signUp = rows.find((row) => row.id === signUpId);
	const offApp = rows.find((row) => row.id === offAppId);
	if (signUp === undefined || offApp === undefined) {
		return { ok: false, reason: "unknown_recruit" };
	}
	if (signUp.invitedBy !== offApp.invitedBy) {
		return { ok: false, reason: "different_inviter" };
	}
	if (signUp.userId === null) return { ok: false, reason: "sign_up_off_app" };
	if (offApp.userId !== null) return { ok: false, reason: "not_off_app" };
	// the off-app record's code is released by its delete before the survivor takes it, since the
	// code is unique across recruits
	await db.batch([
		db
			.insert(recruitItem)
			.select(
				db
					.select({
						recruitId: sql<string>`${signUpId}`.as("recruit_id"),
						itemId: recruitItem.itemId,
						doneOn: recruitItem.doneOn,
						receiptNumber: recruitItem.receiptNumber,
						via: recruitItem.via,
					})
					.from(recruitItem)
					.where(eq(recruitItem.recruitId, offAppId)),
			)
			.onConflictDoUpdate({
				target: [recruitItem.recruitId, recruitItem.itemId],
				set: {
					doneOn: sql`excluded.done_on`,
					receiptNumber: sql`excluded.receipt_number`,
					via: sql`excluded.via`,
				},
				setWhere: sql`excluded.done_on < ${recruitItem.doneOn}`,
			}),
		db
			.insert(recruitSessionMember)
			.select(
				db
					.select({
						sessionId: recruitSessionMember.sessionId,
						recruitId: sql<string>`${signUpId}`.as("recruit_id"),
					})
					.from(recruitSessionMember)
					.innerJoin(
						recruitSession,
						eq(recruitSession.id, recruitSessionMember.sessionId),
					)
					.where(
						and(
							eq(recruitSessionMember.recruitId, offAppId),
							or(
								lt(recruitSession.heldOn, today),
								notExists(
									db
										.select({ id: keptSession.id })
										.from(keptMember)
										.innerJoin(
											keptSession,
											eq(keptSession.id, keptMember.sessionId),
										)
										.where(
											and(
												eq(keptMember.recruitId, signUpId),
												eq(keptSession.itemId, recruitSession.itemId),
												gte(keptSession.heldOn, today),
											),
										),
								),
							),
						),
					),
			)
			.onConflictDoNothing(),
		db.delete(recruit).where(eq(recruit.id, offAppId)),
		db
			.update(recruit)
			.set({
				examRoute: signUp.examRoute ?? offApp.examRoute,
				agentCode: signUp.agentCode ?? offApp.agentCode,
			})
			.where(eq(recruit.id, signUpId)),
	]);
	return { ok: true };
}
