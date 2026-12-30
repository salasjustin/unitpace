import {
	and,
	asc,
	desc,
	eq,
	exists,
	gte,
	inArray,
	lt,
	ne,
	notExists,
	notInArray,
	type SQL,
	sql,
} from "drizzle-orm";
import {
	type ComposeAs,
	refuseSeat,
	type SeatRefusal,
} from "@/activity/compose-writes";
import type { AuthDeps } from "@/auth/auth.server";
import type { Db } from "@/db/client";
import {
	journeyItem,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { CAREER_PREVIEW_ITEM } from "./career-preview";
import { readJourney } from "./journey.server";
import { isOwed, recruitName } from "./recruit-record.server";
import { tickRecruitItemAndEmail } from "./step-email.server";

/** past sessions the sessions page keeps, latest first */
const PAST_SHOWN = 5;

export interface SessionMember {
	recruitId: string;
	name: string;
	/**
	 * the item is done on the session's day, which marking attendance records; a tick on another day
	 * is a sitting elsewhere. never true ahead of the day, since no tick takes a future date
	 */
	attended: boolean;
}

export interface RecruitSession {
	id: string;
	item: { id: string; name: string };
	/** manila yyyy-mm-dd */
	heldOn: string;
	/** manila hh:mm, 24-hour */
	startsAt: string | null;
	/** a venue's name in words */
	place: string | null;
	/** an online session's url; may stand beside a place */
	meetingLink: string | null;
	/** by name; an absentee stays in the batch once attendance is marked */
	members: SessionMember[];
}

export interface RecruitSessions {
	/** held today or later, soonest first: today's is both editable and markable */
	upcoming: RecruitSession[];
	/** the last few held before today, latest first */
	past: RecruitSession[];
	/** every dated item in the journey's order: what a session can be scheduled for */
	choices: SessionChoice[];
}

/** a dated item and the recruits a session for it could take */
export interface SessionChoice {
	item: { id: string; name: string };
	/** by name: every recruit whose route owes the item and who has not done it */
	owing: OwingRecruit[];
}

export interface OwingRecruit {
	recruitId: string;
	name: string;
	/** false for a record added by name, whom no email reaches */
	onApp: boolean;
	/** never signed in; the admin schedules them all the same */
	signedIn: boolean;
	/** the session they are already down for, which a schedule refuses unless it moves them */
	upcoming: { sessionId: string; heldOn: string } | null;
}

const sessionRows = (db: Db) =>
	db
		.select({
			id: recruitSession.id,
			itemId: recruitSession.itemId,
			itemName: journeyItem.name,
			heldOn: recruitSession.heldOn,
			startsAt: recruitSession.startsAt,
			place: recruitSession.place,
			meetingLink: recruitSession.meetingLink,
		})
		.from(recruitSession)
		.innerJoin(journeyItem, eq(journeyItem.id, recruitSession.itemId));

/** the sessions page: what is coming up, and who came to what was just held */
export async function readRecruitSessions(
	db: Db,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<RecruitSessions> {
	const [upcoming, past, choices] = await Promise.all([
		sessionRows(db)
			.where(gte(recruitSession.heldOn, today))
			// two on one day keep the order they were scheduled in
			.orderBy(asc(recruitSession.heldOn), asc(recruitSession.createdOn)),
		sessionRows(db)
			.where(lt(recruitSession.heldOn, today))
			.orderBy(desc(recruitSession.heldOn), desc(recruitSession.createdOn))
			.limit(PAST_SHOWN),
		readChoices(db, today),
	]);
	const members = await db
		.select({
			sessionId: recruitSessionMember.sessionId,
			recruitId: recruitSessionMember.recruitId,
			name: recruitName,
			doneOn: recruitItem.doneOn,
		})
		.from(recruitSessionMember)
		.innerJoin(
			recruitSession,
			eq(recruitSession.id, recruitSessionMember.sessionId),
		)
		.innerJoin(recruit, eq(recruit.id, recruitSessionMember.recruitId))
		.leftJoin(user, eq(user.id, recruit.userId))
		.leftJoin(
			recruitItem,
			and(
				eq(recruitItem.recruitId, recruitSessionMember.recruitId),
				eq(recruitItem.itemId, recruitSession.itemId),
			),
		)
		.where(
			inArray(
				recruitSessionMember.sessionId,
				[...upcoming, ...past].map((session) => session.id),
			),
		)
		.orderBy(asc(recruitName));
	const withMembers = (row: SessionRow): RecruitSession => ({
		id: row.id,
		item: { id: row.itemId, name: row.itemName },
		heldOn: row.heldOn,
		startsAt: row.startsAt,
		place: row.place,
		meetingLink: row.meetingLink,
		members: members
			.filter((member) => member.sessionId === row.id)
			.map(({ recruitId, name, doneOn }) => ({
				recruitId,
				name,
				attended: doneOn === row.heldOn,
			})),
	});
	return {
		upcoming: upcoming.map(withMembers),
		past: past.map(withMembers),
		choices,
	};
}

type SessionRow = Awaited<ReturnType<typeof sessionRows>>[number];

async function readChoices(db: Db, today: string): Promise<SessionChoice[]> {
	const [journey, recruits, ticks, booked] = await Promise.all([
		readJourney(db),
		db
			.select({
				recruitId: recruit.id,
				name: recruitName,
				onApp: sql<boolean>`${recruit.userId} is not null`.mapWith(Boolean),
				signedIn: sql<boolean>`coalesce(${user.emailVerified}, 0)`.mapWith(
					Boolean,
				),
				examRoute: recruit.examRoute,
			})
			.from(recruit)
			.leftJoin(user, eq(user.id, recruit.userId))
			.orderBy(asc(recruitName)),
		db
			.select({ recruitId: recruitItem.recruitId, itemId: recruitItem.itemId })
			.from(recruitItem)
			.innerJoin(journeyItem, eq(journeyItem.id, recruitItem.itemId))
			.where(eq(journeyItem.kind, "dated")),
		db
			.select({
				recruitId: recruitSessionMember.recruitId,
				itemId: recruitSession.itemId,
				sessionId: recruitSession.id,
				heldOn: recruitSession.heldOn,
			})
			.from(recruitSessionMember)
			.innerJoin(
				recruitSession,
				eq(recruitSession.id, recruitSessionMember.sessionId),
			)
			.where(gte(recruitSession.heldOn, today)),
	]);
	const key = (recruitId: string, itemId: string) => `${recruitId} ${itemId}`;
	const done = new Set(ticks.map((tick) => key(tick.recruitId, tick.itemId)));
	const bookedOn = new Map(
		booked.map(({ recruitId, itemId, ...session }) => [
			key(recruitId, itemId),
			session,
		]),
	);
	return journey
		.flatMap((group) => group.items)
		.filter((item) => item.kind === "dated")
		.map((item) => ({
			item: { id: item.id, name: item.name },
			owing: recruits
				.filter(
					(one) =>
						isOwed(item, one.examRoute) &&
						!done.has(key(one.recruitId, item.id)),
				)
				.map(({ examRoute: _, ...one }) => ({
					...one,
					upcoming: bookedOn.get(key(one.recruitId, item.id)) ?? null,
				})),
		}));
}

export interface ScheduleRecruitSession extends ComposeAs {
	/** the caller's own id for the session: a second schedule under it is the same press again */
	sessionId?: string;
	itemId: string;
	/** manila yyyy-mm-dd, any day: ahead of today, or one already held */
	heldOn: string;
	/** manila hh:mm, 24-hour; a career preview's is required */
	startsAt: string | null;
	place: string | null;
	meetingLink: string | null;
	recruitIds: string[];
	/** takes a recruit out of their other upcoming session for the item rather than refusing them */
	move?: boolean;
}

type ItemRefusal =
	| { ok: false; reason: "unknown_item" }
	/** a tick, a payment or the coding pair: only a dated item has a sitting */
	| { ok: false; reason: "not_dated" };

/**
 * a career preview's invite tells the recruit when and where to come: a start time, and a place or a
 * meeting link or both. another item's session may leave all three out
 */
type CareerPreviewRefusal =
	| { ok: false; reason: "starts_at_required" }
	| { ok: false; reason: "place_or_link_required" };

/** ids no recruit record holds, as sent */
type UnknownRecruits = {
	ok: false;
	reason: "unknown_recruit";
	recruitIds: string[];
};

/** recruits whose item is done already, so a sitting has nothing left to give them; by name */
type AlreadyDone = {
	ok: false;
	reason: "already_done";
	done: { recruitId: string; name: string }[];
};

/** a recruit's upcoming session for the same item, which they would hold two of */
export interface HeldSession {
	recruitId: string;
	name: string;
	sessionId: string;
	/** manila yyyy-mm-dd */
	heldOn: string;
}

/** a recruit holds at most one upcoming session per item; `move: true` moves them instead */
type AlreadyScheduled = {
	ok: false;
	reason: "already_scheduled";
	/** by name */
	held: HeldSession[];
};

export type ScheduleRecruitSessionResult =
	| { ok: true; sessionId: string }
	| SeatRefusal
	| ItemRefusal
	| CareerPreviewRefusal
	| UnknownRecruits
	| AlreadyDone
	| AlreadyScheduled;

/**
 * the schedule, who its own insert put in the batch and what a move took them out of: nothing when
 * a repeated press found the session already there, so a double-pressed one is told once
 */
export async function writeSchedule(
	db: Db,
	draft: ScheduleRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<
	| Exclude<ScheduleRecruitSessionResult, { ok: true }>
	| { ok: true; sessionId: string; joined: string[]; left: SessionLeft[] }
> {
	const seat = refuseSeat(draft.actor);
	if (seat) return seat;
	const recruitIds = [...new Set(draft.recruitIds)];
	const [[item], unknown] = await Promise.all([
		db
			.select({ kind: journeyItem.kind })
			.from(journeyItem)
			.where(eq(journeyItem.id, draft.itemId))
			.limit(1),
		unknownRecruits(db, recruitIds),
	]);
	if (item === undefined) return { ok: false, reason: "unknown_item" };
	if (item.kind !== "dated") return { ok: false, reason: "not_dated" };
	if (draft.itemId === CAREER_PREVIEW_ITEM) {
		const refused = refuseCareerPreview(draft);
		if (refused) return refused;
	}
	if (unknown) return unknown;
	const done = await refuseDone(db, draft.itemId, recruitIds);
	if (done) return done;
	const upcoming = draft.heldOn >= today;
	const moving = upcoming && draft.move === true;
	const sessionId = draft.sessionId ?? crypto.randomUUID();
	const clash = { itemId: draft.itemId, recruitIds, today, except: sessionId };
	const refusesClash = upcoming && !moving;
	if (refusesClash) {
		const held = await refuseHeld(db, clash);
		if (held) return held;
	}
	const unheld = refusesClash && notExists(heldElsewhere(db, clash));
	const landed = sessionExists(db, sessionId);
	// every statement stays in the batch so the results destructure by position
	const [, joined, vacated, removed] = await db.batch([
		// the guard is read again inside the insert, so a double-pressed schedule lands one session
		db
			.insert(recruitSession)
			.select(
				// by position, in the order `recruitSession` declares its columns
				sql`select ${sessionId}, ${draft.itemId}, ${draft.heldOn}, ${draft.startsAt}, ${draft.place}, ${draft.meetingLink}, ${today} where ${
					unheld || notExists(twinSession(db, draft, recruitIds))
				}`,
			)
			// the id already there is this press sent again
			.onConflictDoNothing(),
		db
			.insert(recruitSessionMember)
			.select(
				db
					.select({
						sessionId: sql<string>`${sessionId}`.as("session_id"),
						recruitId: recruit.id,
					})
					.from(recruit)
					.where(
						and(inArray(recruit.id, recruitIds), landed, unheld || undefined),
					),
			)
			.onConflictDoNothing()
			.returning({ recruitId: recruitSessionMember.recruitId }),
		...leaving(db, moving ? clash : { ...clash, recruitIds: [] }, landed),
	]);
	if (await readSession(db, sessionId)) {
		return {
			ok: true,
			sessionId,
			joined: joined.map((one) => one.recruitId),
			left: leftFrom(vacated, removed),
		};
	}
	if (!refusesClash) {
		const [twin] = await twinSession(db, draft, recruitIds).limit(1);
		if (twin) return { ok: true, sessionId: twin.id, joined: [], left: [] };
	}
	const held = await refuseHeld(db, clash);
	// the clash that stopped the insert was cancelled before this read
	if (held === undefined)
		throw new Error("session neither scheduled nor refused");
	return held;
}

export interface EditRecruitSession extends ComposeAs {
	sessionId: string;
	/** manila yyyy-mm-dd; each field left out stays as it was */
	heldOn?: string;
	/** manila hh:mm, 24-hour; null clears it, bar a career preview's */
	startsAt?: string | null;
	/** null clears it */
	place?: string | null;
	/** null clears it */
	meetingLink?: string | null;
	/** the whole batch as it should stand */
	recruitIds?: string[];
	move?: boolean;
}

type UnknownSession = { ok: false; reason: "unknown_session" };

export type EditRecruitSessionResult =
	| { ok: true }
	| SeatRefusal
	| UnknownSession
	/** held before today: what it was is attendance's to record now */
	| { ok: false; reason: "session_past" }
	| CareerPreviewRefusal
	| UnknownRecruits
	| AlreadyDone
	| AlreadyScheduled;

/** what one edit's own write changed, read inside it, so a double-pressed edit is told once */
export interface SessionEdited {
	was: SessionFields;
	is: SessionFields;
	/** members the write put in */
	joined: string[];
	/** members the write took out */
	dropped: string[];
	/** every member as the write left them */
	members: string[];
	/** the item's other upcoming sessions a move took members out of */
	left: SessionLeft[];
}

/**
 * a session not yet held: its day, time, place, link or batch. only a recruit the batch adds is held to
 * the item still owed; a member ticked done since stays until the batch drops them
 */
export async function writeEdit(
	db: Db,
	change: EditRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<
	| Exclude<EditRecruitSessionResult, { ok: true }>
	| ({ ok: true } & SessionEdited)
> {
	const seat = refuseSeat(change.actor);
	if (seat) return seat;
	const { sessionId, heldOn, startsAt, place, meetingLink } = change;
	const members = change.recruitIds && [...new Set(change.recruitIds)];
	const [session, unknown, batch] = await Promise.all([
		readSession(db, sessionId),
		members && unknownRecruits(db, members),
		members && membersOf(db, sessionId),
	]);
	if (session === undefined) return { ok: false, reason: "unknown_session" };
	if (session.heldOn < today) return { ok: false, reason: "session_past" };
	if (session.itemId === CAREER_PREVIEW_ITEM) {
		const refused = refuseCareerPreview({
			startsAt: startsAt === undefined ? session.startsAt : startsAt,
			place: place === undefined ? session.place : place,
			meetingLink:
				meetingLink === undefined ? session.meetingLink : meetingLink,
		});
		if (refused) return refused;
	}
	if (unknown) return unknown;
	const inBatch = new Set(batch?.map((member) => member.recruitId));
	const added = members?.filter((recruitId) => !inBatch.has(recruitId)) ?? [];
	const done =
		added.length > 0 ? await refuseDone(db, session.itemId, added) : undefined;
	if (done) return done;
	const clash = members && {
		itemId: session.itemId,
		recruitIds: members,
		today,
		except: sessionId,
	};
	const stillUpcoming = (heldOn ?? session.heldOn) >= today;
	const moving = clash && stillUpcoming && change.move === true;
	const refusing = clash && stillUpcoming && !moving ? clash : undefined;
	// every write below is held to the clash as the batch finds it, so two edits racing can't both
	// book one recruit twice
	const unheld = refusing && notExists(heldElsewhere(db, refusing));
	const fields = {
		...(heldOn !== undefined && { heldOn }),
		...(startsAt !== undefined && { startsAt }),
		...(place !== undefined && { place }),
		...(meetingLink !== undefined && { meetingLink }),
	};
	// every statement stays in the batch so the results destructure by position; one with nothing
	// to do is given nobody
	const nobody: Clash = { itemId: session.itemId, recruitIds: [], today };
	const thisSession = eq(recruitSession.id, sessionId);
	const stillThere = sessionExists(db, sessionId);
	const [[was], held, vacated, removed, [is], dropped, joined, after] =
		await db.batch([
			db.select(sessionFields).from(recruitSession).where(thisSession),
			heldRows(db, refusing ?? nobody),
			// a cancel landing since the read above leaves the batch where it was
			...leaving(db, (moving && clash) || nobody, stillThere),
			Object.keys(fields).length > 0
				? db
						.update(recruitSession)
						.set(fields)
						.where(and(thisSession, unheld))
						.returning(sessionFields)
				: db.select(sessionFields).from(recruitSession).where(thisSession),
			db
				.delete(recruitSessionMember)
				.where(
					and(
						eq(recruitSessionMember.sessionId, sessionId),
						members
							? notInArray(recruitSessionMember.recruitId, members)
							: inArray(recruitSessionMember.recruitId, []),
						unheld,
					),
				)
				.returning({ recruitId: recruitSessionMember.recruitId }),
			db
				.insert(recruitSessionMember)
				.select(
					db
						.select({
							sessionId: sql<string>`${sessionId}`.as("session_id"),
							recruitId: recruit.id,
						})
						.from(recruit)
						.where(and(inArray(recruit.id, members ?? []), stillThere, unheld)),
				)
				.onConflictDoNothing()
				.returning({ recruitId: recruitSessionMember.recruitId }),
			membersOf(db, sessionId),
		]);
	if (held.length > 0) return { ok: false, reason: "already_scheduled", held };
	if (was === undefined || is === undefined)
		return { ok: false, reason: "unknown_session" };
	return {
		ok: true,
		was,
		is,
		joined: joined.map((one) => one.recruitId),
		dropped: dropped.map((one) => one.recruitId),
		members: after.map((one) => one.recruitId),
		left: leftFrom(vacated, removed),
	};
}

export interface CancelRecruitSession extends ComposeAs {
	sessionId: string;
}

export type CancelRecruitSessionResult =
	| { ok: true }
	| SeatRefusal
	| UnknownSession
	| { ok: false; reason: "session_past" };

/** a session as a write found or left it */
export type SessionFields = NonNullable<
	Awaited<ReturnType<typeof readSession>>
>;

/** what one write took a batch out of: the session as it stood, and who was in it */
export interface SessionLeft {
	session: SessionFields;
	recruitIds: string[];
}

/**
 * a session not yet held goes, and its batch with it; each recruit's item stays as it was. answers
 * what its own delete removed: null when another cancel got there first, so a double-pressed one is
 * told once
 */
export async function writeCancel(
	db: Db,
	cancel: CancelRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<
	| Exclude<CancelRecruitSessionResult, { ok: true }>
	| { ok: true; cancelled: SessionLeft | null }
> {
	const seat = refuseSeat(cancel.actor);
	if (seat) return seat;
	const session = await readSession(db, cancel.sessionId);
	if (session === undefined) return { ok: false, reason: "unknown_session" };
	if (session.heldOn < today) return { ok: false, reason: "session_past" };
	const [batch, [cancelled]] = await db.batch([
		// read first: the delete takes the batch with the session
		membersOf(db, cancel.sessionId),
		db
			.delete(recruitSession)
			.where(eq(recruitSession.id, cancel.sessionId))
			.returning(sessionFields),
	]);
	return {
		ok: true,
		cancelled: cancelled
			? { session: cancelled, recruitIds: batch.map((one) => one.recruitId) }
			: null,
	};
}

export interface MarkSessionAttendance extends ComposeAs {
	sessionId: string;
	/** the members who came; one left out stays open, and in the batch */
	attended: string[];
}

export type MarkSessionAttendanceResult =
	| { ok: true }
	| SeatRefusal
	| UnknownSession
	/** held after today: nobody has come yet */
	| { ok: false; reason: "session_not_held" }
	/** ids the session's batch does not hold, as sent */
	| { ok: false; reason: "not_a_member"; recruitIds: string[] };

/**
 * each attendee's item ticked done on the session's day, through the admin's own tick: a tick that
 * completes a group sends the step email as one on the recruit's page does. an attendee already
 * ticked takes the session's day; nobody is unticked, which the recruit's page is for
 */
export async function markSessionAttendance(
	deps: AuthDeps,
	mark: MarkSessionAttendance,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<MarkSessionAttendanceResult> {
	const seat = refuseSeat(mark.actor);
	if (seat) return seat;
	const { db } = deps;
	const session = await readSession(db, mark.sessionId);
	if (session === undefined) return { ok: false, reason: "unknown_session" };
	if (session.heldOn > today) return { ok: false, reason: "session_not_held" };
	const batch = new Set(
		(await membersOf(db, mark.sessionId)).map((member) => member.recruitId),
	);
	const attended = [...new Set(mark.attended)];
	const outside = attended.filter((recruitId) => !batch.has(recruitId));
	if (outside.length > 0) {
		return { ok: false, reason: "not_a_member", recruitIds: outside };
	}
	await Promise.all(
		attended.map(async (recruitId) => {
			const ticked = await tickRecruitItemAndEmail(
				deps,
				{
					actor: mark.actor,
					recruitId,
					itemId: session.itemId,
					doneOn: session.heldOn,
					fromSession: true,
				},
				today,
			);
			// a member's record and a dated item, on a day not after today: nothing here refuses
			if (!ticked.ok)
				throw new Error(`attendance not ticked: ${ticked.reason}`);
		}),
	);
	return { ok: true };
}

const refuseCareerPreview = (session: {
	startsAt: string | null;
	place: string | null;
	meetingLink: string | null;
}): CareerPreviewRefusal | undefined => {
	if (session.startsAt === null)
		return { ok: false, reason: "starts_at_required" };
	if (session.place === null && session.meetingLink === null)
		return { ok: false, reason: "place_or_link_required" };
	return undefined;
};

const sessionFields = {
	itemId: recruitSession.itemId,
	heldOn: recruitSession.heldOn,
	startsAt: recruitSession.startsAt,
	place: recruitSession.place,
	meetingLink: recruitSession.meetingLink,
};

const sessionExists = (db: Db, sessionId: string) =>
	exists(
		db
			.select({ id: recruitSession.id })
			.from(recruitSession)
			.where(eq(recruitSession.id, sessionId)),
	);

const membersOf = (db: Db, sessionId: string) =>
	db
		.select({ recruitId: recruitSessionMember.recruitId })
		.from(recruitSessionMember)
		.where(eq(recruitSessionMember.sessionId, sessionId));

const readSession = async (db: Db, sessionId: string) =>
	(
		await db
			.select(sessionFields)
			.from(recruitSession)
			.where(eq(recruitSession.id, sessionId))
			.limit(1)
	)[0];

interface Clash {
	itemId: string;
	recruitIds: string[];
	/** manila yyyy-mm-dd */
	today: string;
	/** the session being scheduled or edited, which a recruit's own membership does not clash with */
	except?: string;
}

/** the item's sessions held today or later, bar `except` */
const upcomingFor = ({ itemId, today, except }: Clash) =>
	and(
		eq(recruitSession.itemId, itemId),
		gte(recruitSession.heldOn, today),
		except === undefined ? undefined : ne(recruitSession.id, except),
	);

/** the recruits' memberships in those sessions, over a member row joined to its session */
const holding = (clash: Clash) =>
	and(
		upcomingFor(clash),
		inArray(recruitSessionMember.recruitId, clash.recruitIds),
	);

const heldElsewhere = (db: Db, clash: Clash) =>
	db
		.select({ recruitId: recruitSessionMember.recruitId })
		.from(recruitSessionMember)
		.innerJoin(
			recruitSession,
			eq(recruitSession.id, recruitSessionMember.sessionId),
		)
		.where(holding(clash));

/** the recruits' memberships in the item's other upcoming sessions, by name */
const heldRows = (db: Db, clash: Clash) =>
	db
		.select({
			recruitId: recruitSessionMember.recruitId,
			name: recruitName,
			sessionId: recruitSession.id,
			heldOn: recruitSession.heldOn,
		})
		.from(recruitSessionMember)
		.innerJoin(
			recruitSession,
			eq(recruitSession.id, recruitSessionMember.sessionId),
		)
		.innerJoin(recruit, eq(recruit.id, recruitSessionMember.recruitId))
		.leftJoin(user, eq(user.id, recruit.userId))
		.where(holding(clash))
		.orderBy(asc(recruitName));

async function refuseHeld(
	db: Db,
	clash: Clash,
): Promise<AlreadyScheduled | undefined> {
	const held = await heldRows(db, clash);
	return held.length === 0
		? undefined
		: { ok: false, reason: "already_scheduled", held };
}

/** takes the recruits out of the item's other upcoming sessions, when `only` holds */
const leaveOthers = (db: Db, clash: Clash, only: SQL) =>
	db
		.delete(recruitSessionMember)
		.where(
			and(
				only,
				inArray(recruitSessionMember.recruitId, clash.recruitIds),
				inArray(
					recruitSessionMember.sessionId,
					db
						.select({ id: recruitSession.id })
						.from(recruitSession)
						.where(upcomingFor(clash)),
				),
			),
		)
		.returning({
			sessionId: recruitSessionMember.sessionId,
			recruitId: recruitSessionMember.recruitId,
		});

/**
 * a move out of the item's other upcoming sessions, when `only` holds: the sessions as they stood,
 * read before the delete that empties them, then the delete
 */
const leaving = (db: Db, clash: Clash, only: SQL) =>
	[
		db
			.select({ id: recruitSession.id, ...sessionFields })
			.from(recruitSession)
			.where(
				and(
					upcomingFor(clash),
					inArray(
						recruitSession.id,
						db
							.select({ id: recruitSessionMember.sessionId })
							.from(recruitSessionMember)
							.where(inArray(recruitSessionMember.recruitId, clash.recruitIds)),
					),
				),
			),
		leaveOthers(db, clash, only),
	] as const;

/** each session `leaving` took members out of, with the ones it took */
const leftFrom = (
	sessions: ({ id: string } & SessionFields)[],
	removed: { sessionId: string; recruitId: string }[],
): SessionLeft[] =>
	sessions.flatMap(({ id, ...session }) => {
		const recruitIds = removed
			.filter((one) => one.sessionId === id)
			.map((one) => one.recruitId);
		return recruitIds.length > 0 ? [{ session, recruitIds }] : [];
	});

/**
 * a session for the item on the same day, at the same time, place and link, already holding every
 * recruit: the same schedule sent again by a caller that minted no id
 */
const twinSession = (
	db: Db,
	draft: ScheduleRecruitSession,
	recruitIds: string[],
) =>
	db
		.select({ id: recruitSession.id })
		.from(recruitSession)
		.where(
			and(
				eq(recruitSession.itemId, draft.itemId),
				eq(recruitSession.heldOn, draft.heldOn),
				sql`${recruitSession.startsAt} is ${draft.startsAt}`,
				sql`${recruitSession.place} is ${draft.place}`,
				sql`${recruitSession.meetingLink} is ${draft.meetingLink}`,
				sql`(select count(*) from ${recruitSessionMember} where ${recruitSessionMember.sessionId} = ${recruitSession.id} and ${inArray(recruitSessionMember.recruitId, recruitIds)}) = ${recruitIds.length}`,
			),
		);

async function refuseDone(
	db: Db,
	itemId: string,
	recruitIds: string[],
): Promise<AlreadyDone | undefined> {
	const done = await db
		.select({ recruitId: recruitItem.recruitId, name: recruitName })
		.from(recruitItem)
		.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
		.leftJoin(user, eq(user.id, recruit.userId))
		.where(
			and(
				eq(recruitItem.itemId, itemId),
				inArray(recruitItem.recruitId, recruitIds),
			),
		)
		.orderBy(asc(recruitName));
	return done.length === 0
		? undefined
		: { ok: false, reason: "already_done", done };
}

async function unknownRecruits(
	db: Db,
	recruitIds: string[],
): Promise<UnknownRecruits | undefined> {
	const held = new Set(
		(
			await db
				.select({ id: recruit.id })
				.from(recruit)
				.where(inArray(recruit.id, recruitIds))
		).map((row) => row.id),
	);
	const unknown = recruitIds.filter((id) => !held.has(id));
	return unknown.length === 0
		? undefined
		: { ok: false, reason: "unknown_recruit", recruitIds: unknown };
}
