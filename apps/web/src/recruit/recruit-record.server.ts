import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
	refuseActivityDate,
	type WriteRefusal,
} from "@/activity/activity.server";
import {
	type ComposeAs,
	refuseSeat,
	type SeatRefusal,
} from "@/activity/compose-writes";
import type { ExamRoute } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import type { Db } from "@/db/client";
import {
	agent,
	type CareerPreviewVia,
	type JourneyItemKind,
	journeyItem,
	type RecruitVia,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import { CAREER_PREVIEW_ITEM } from "./career-preview";
import {
	type JourneyGroup,
	type JourneyItem,
	readJourney,
} from "./journey.server";

/** where a recruit stands on the journey */
export interface JourneyStanding {
	/** the first group, in the funnel's order, holding an item still to do; `done` once none does */
	currentGroup: RecruitmentGroup | "done";
	/** that group's first item still to do: the board's *Now at* */
	nextItem: { id: string; name: string } | null;
	/** items done, of `total` */
	done: number;
	/**
	 * the items the recruit's exam route asks for: every item until a route is named, then every
	 * item holding no route or holding theirs. an item held to another route is shown, never owed
	 */
	total: number;
}

/** one row of the admin's recruit list */
export interface RecruitRow extends JourneyStanding {
	/** the recruit record's id */
	id: string;
	name: string;
	/** null for a recruit off the app */
	email: string | null;
	/** holds a sign-in; one added by hand by name holds none until linked to a sign-up */
	onApp: boolean;
	/** has signed in, which verifies the address; until then anyone with the link could have typed it */
	signedIn: boolean;
	/** the seat's own name where the code has one, else the carrier's spelling, else the code */
	invitedBy: { agentCode: string; name: string };
	via: RecruitVia;
	/** manila yyyy-mm-dd */
	signedUpOn: string;
	examRoute: ExamRoute | null;
	agentCode: string | null;
	/** the agent list's appointment date for `agentCode`: the recruit counts as coded once it exists */
	codedOn: string | null;
}

const inviterSeat = alias(user, "inviter_seat");
const codedAgent = alias(agent, "coded_agent");

/** a signed-in recruit's name is their sign-in's; one off the app keeps the name typed for them */
export const recruitName = sql<string>`coalesce(${user.name}, ${recruit.name})`;

const onApp = sql<boolean>`${recruit.userId} is not null`.mapWith(Boolean);

/** a recruit's identity, with the inviter and the coded date joined in; no `db.batch`: `name` repeats */
const recruitRows = (db: Db) =>
	db
		.select({
			id: recruit.id,
			name: recruitName,
			email: user.email,
			onApp,
			signedIn: sql<boolean>`coalesce(${user.emailVerified}, 0)`.mapWith(
				Boolean,
			),
			role: user.role,
			facebook: recruit.facebook,
			inviterCode: recruit.invitedBy,
			inviterName: sql<string>`coalesce(${inviterSeat.name}, ${agent.name}, ${recruit.invitedBy})`,
			via: recruit.via,
			signedUpOn: recruit.signedUpOn,
			examRoute: recruit.examRoute,
			agentCode: recruit.agentCode,
			codedOn: codedAgent.appointmentDate,
		})
		.from(recruit)
		.leftJoin(user, eq(user.id, recruit.userId))
		.innerJoin(agent, eq(agent.agentCode, recruit.invitedBy))
		.leftJoin(inviterSeat, eq(inviterSeat.agentCode, recruit.invitedBy))
		.leftJoin(codedAgent, eq(codedAgent.agentCode, recruit.agentCode));

type RecruitIdentity = Awaited<ReturnType<typeof recruitRows>>[number];

/** every recruit who signed up, signed in or not, newest sign-up first */
export async function readRecruits(
	db: Db,
	/** narrows the list; reads `recruit` and `user` only, the two tables both queries join */
	where?: SQL,
): Promise<RecruitRow[]> {
	const [journey, rows, ticks] = await Promise.all([
		readJourney(db),
		recruitRows(db)
			.where(where)
			// two sign-ups on one manila day keep the order they happened in
			.orderBy(desc(recruit.signedUpOn), desc(user.createdAt)),
		db
			.select({ recruitId: recruitItem.recruitId, itemId: recruitItem.itemId })
			.from(recruitItem)
			.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
			.leftJoin(user, eq(user.id, recruit.userId))
			.where(where),
	]);
	const doneBy = new Map<string, Set<string>>();
	for (const tick of ticks) {
		const done = doneBy.get(tick.recruitId) ?? new Set<string>();
		done.add(tick.itemId);
		doneBy.set(tick.recruitId, done);
	}
	return rows.map((row) => ({
		...asListed(row),
		...standingOf(journey, row, doneBy.get(row.id) ?? new Set()),
	}));
}

/** what a done item records: the day ticked, given or paid, and a payment's receipt number */
export interface ItemProgress {
	/** manila yyyy-mm-dd; for *date coded*, the agent list's appointment date */
	doneOn: string;
	receiptNumber: string | null;
	/** how a done career preview was reached; null on every other item */
	via: CareerPreviewVia | null;
}

/** the session a recruit is down for on a dated item */
export interface ItemSession {
	sessionId: string;
	/** manila yyyy-mm-dd, today or later */
	heldOn: string;
	/** manila hh:mm, 24-hour */
	startsAt: string | null;
	place: string | null;
	meetingLink: string | null;
}

export interface RecruitJourneyItem extends JourneyItem {
	done: boolean;
	/**
	 * the record behind a done item; null while undone, and always for *agent code*, which records
	 * the code itself (`RecruitPage.agentCode`) and no date
	 */
	progress: ItemProgress | null;
	/** an undone dated item's upcoming session, if the recruit is in one; null otherwise */
	session: ItemSession | null;
}

export interface RecruitJourneyGroup extends Omit<JourneyGroup, "items"> {
	items: RecruitJourneyItem[];
}

/** a recruit's page: who they are, their route and code, and every journey item with its progress */
export interface RecruitPage extends RecruitRow {
	/** a profile url or handle, as the recruit typed it */
	facebook: string | null;
	/** made an agent: their sign-in is an agent seat, and the code is its own now */
	isAgent: boolean;
	/** every group in the funnel's order and every item in it, the ones off their route included */
	groups: RecruitJourneyGroup[];
}

/** one recruit's page, or null for an id no recruit holds */
export async function readRecruit(
	db: Db,
	recruitId: string,
	/** manila yyyy-mm-dd: a session on it or after is still ahead */
	today: string,
): Promise<RecruitPage | null> {
	const [journey, [row], ticks, sessions] = await Promise.all([
		readJourney(db),
		recruitRows(db).where(eq(recruit.id, recruitId)).limit(1),
		db
			.select({
				itemId: recruitItem.itemId,
				doneOn: recruitItem.doneOn,
				receiptNumber: recruitItem.receiptNumber,
				via: recruitItem.via,
			})
			.from(recruitItem)
			.where(eq(recruitItem.recruitId, recruitId)),
		upcomingSessionsOf(db, recruitId, today),
	]);
	if (row === undefined) return null;
	const recorded = new Map(
		ticks.map(({ itemId, ...progress }) => [itemId, progress]),
	);
	const ticked = new Set(recorded.keys());
	const progressOf = (item: JourneyItem): ItemProgress | null => {
		if (item.kind === "coded-on") {
			return row.codedOn === null
				? null
				: { doneOn: row.codedOn, receiptNumber: null, via: null };
		}
		if (item.kind === "agent-code") return null;
		return recorded.get(item.id) ?? null;
	};
	return {
		...asListed(row),
		facebook: row.facebook,
		isAgent: row.role !== null && row.role !== "recruit",
		...standingOf(journey, row, ticked),
		groups: journey.map((group) => ({
			...group,
			items: group.items.map((item) => {
				const done = isDone(item, row, ticked);
				return {
					...item,
					done,
					progress: progressOf(item),
					session: done ? null : (sessions.get(item.id) ?? null),
				};
			}),
		})),
	};
}

/** the recruit's sessions held today or later, the soonest on each item */
async function upcomingSessionsOf(db: Db, recruitId: string, today: string) {
	const rows = await db
		.select({
			itemId: recruitSession.itemId,
			sessionId: recruitSession.id,
			heldOn: recruitSession.heldOn,
			startsAt: recruitSession.startsAt,
			place: recruitSession.place,
			meetingLink: recruitSession.meetingLink,
		})
		.from(recruitSessionMember)
		.innerJoin(
			recruitSession,
			eq(recruitSession.id, recruitSessionMember.sessionId),
		)
		.where(
			and(
				eq(recruitSessionMember.recruitId, recruitId),
				gte(recruitSession.heldOn, today),
			),
		)
		.orderBy(desc(recruitSession.heldOn));
	// the soonest written last, so it is the one kept
	return new Map(rows.map(({ itemId, ...session }) => [itemId, session]));
}

const asListed = ({
	inviterCode,
	inviterName,
	facebook: _,
	role: __,
	...row
}: RecruitIdentity) => ({
	...row,
	invitedBy: { agentCode: inviterCode, name: inviterName },
});

/** whether an item is on the recruit's route: no route named yet, or an item held to none, is */
export const isOwed = (item: JourneyItem, route: ExamRoute | null) =>
	route === null || item.routes.length === 0 || item.routes.includes(route);

/**
 * whether the recruit has done an item: the coding pair reads the recruit rather than a tick, *date
 * coded* the agent list's appointment date and *agent code* the code the admin typed
 */
const isDone = (
	item: JourneyItem,
	recruitRow: { codedOn: string | null; agentCode: string | null },
	ticked: Set<string>,
) => {
	if (item.kind === "coded-on") return recruitRow.codedOn !== null;
	if (item.kind === "agent-code") return recruitRow.agentCode !== null;
	return ticked.has(item.id);
};

function standingOf(
	journey: JourneyGroup[],
	recruitRow: {
		examRoute: ExamRoute | null;
		codedOn: string | null;
		agentCode: string | null;
	},
	ticked: Set<string>,
): JourneyStanding {
	let done = 0;
	let total = 0;
	let next: { group: RecruitmentGroup; item: JourneyItem } | null = null;
	for (const group of journey) {
		for (const item of group.items) {
			if (!isOwed(item, recruitRow.examRoute)) continue;
			total += 1;
			if (isDone(item, recruitRow, ticked)) done += 1;
			else next ??= { group: group.id, item };
		}
	}
	return {
		currentGroup: next?.group ?? "done",
		nextItem: next && { id: next.item.id, name: next.item.name },
		done,
		total,
	};
}

type UnknownRecruit = { ok: false; reason: "unknown_recruit" };
type UnknownItem = { ok: false; reason: "unknown_item" };

export interface TickRecruitItem extends ComposeAs, RecruitItemRef {
	/** manila yyyy-mm-dd, not after today; a plain tick takes today when none is given */
	doneOn?: string;
	receiptNumber?: string;
	/**
	 * from a held session's attendance: a career preview it records or corrects takes the session as
	 * its route, over a table top logged before it; without it a career preview records no route
	 */
	fromSession?: true;
}

/** the coding pair reads the recruit, so neither is ticked or unticked */
export type CodingRefusal =
	/** *date coded*: the agent list import's appointment date */
	| { ok: false; reason: "from_import" }
	/** *agent code*: done once `setRecruitAgentCode` holds a code */
	| { ok: false; reason: "set_by_agent_code" };

/** what the item's kind asks of a tick: a plain tick takes a date or today, a payment both halves */
export type TickShapeRefusal =
	| { ok: false; reason: "date_required" }
	| { ok: false; reason: "receipt_required" }
	/** a receipt number sent with an item that is not a payment */
	| { ok: false; reason: "receipt_not_taken" }
	| CodingRefusal;

export type TickRecruitItemResult =
	| {
			ok: true;
			/**
			 * the group this tick finished for the recruit's route: the step email's cue. null for a
			 * tick that leaves the group short, and for a correction to an item already done
			 */
			completedGroup: RecruitmentGroup | null;
	  }
	| SeatRefusal
	| UnknownRecruit
	| UnknownItem
	| TickShapeRefusal
	/** yyyy-mm-dd orders as it sorts in time */
	| { ok: false; reason: "future_day" };

/** records a journey item done; ticking one already done replaces its date and receipt */
export async function tickRecruitItem(
	db: Db,
	tick: TickRecruitItem,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<TickRecruitItemResult> {
	const seat = refuseSeat(tick.actor);
	if (seat) return seat;
	const item = await readTarget(db, tick);
	if (!item.ok) return item;
	const shape = refuseTickShape(item.kind, tick);
	if (shape) return shape;
	const doneOn = tick.doneOn ?? today;
	if (doneOn > today) return { ok: false, reason: "future_day" };
	const receiptNumber = tick.receiptNumber ?? null;
	// a career preview marked at a held session is the session's; the um's direct tick names no route,
	// since none was held. a correction keeps the route it was done by, unless the um saw them at a
	// session
	const via =
		tick.fromSession && tick.itemId === CAREER_PREVIEW_ITEM ? "session" : null;
	// the insert that lands is the one that did the item, so a double-pressed tick completes its
	// group once; a tick on a done item is a correction and completes nothing
	const inserted = await db
		.insert(recruitItem)
		.values({
			recruitId: tick.recruitId,
			itemId: tick.itemId,
			doneOn,
			receiptNumber,
			via,
		})
		.onConflictDoNothing()
		.returning({ itemId: recruitItem.itemId });
	if (inserted.length === 0) {
		await db
			.update(recruitItem)
			.set({ doneOn, receiptNumber, ...(via && { via }) })
			.where(theRow(tick));
		return { ok: true, completedGroup: null };
	}
	return {
		ok: true,
		completedGroup: (await isGroupComplete(
			db,
			tick.recruitId,
			item.group,
			today,
		))
			? item.group
			: null,
	};
}

export interface LogTableTop {
	/** the caller's own agent code: only their own recruits take a table top from them */
	agentCode: string | null;
	recruitId: string;
	/** manila yyyy-mm-dd, not after today and in the open month */
	doneOn: string;
}

export type LogTableTopResult =
	| {
			ok: true;
			/** `career-preview` when the table top closed it for the recruit: the step email's cue */
			completedGroup: RecruitmentGroup | null;
	  }
	/** a seat with no agent code has no recruits of its own */
	| { ok: false; reason: "no_agent_code" }
	/** no recruit of the caller's holds the id; another agent's reads the same */
	| UnknownRecruit
	/** held to the open month, as every activity is: challenge standings read it */
	| WriteRefusal
	/** the career preview is already done, by a session or an earlier table top */
	| { ok: false; reason: "already_done" };

/**
 * an agent's own word that their recruit sat a table top: the career preview done that way. never a
 * correction, so a preview already done is refused rather than rerouted
 */
export async function logTableTop(
	db: Db,
	{ agentCode, recruitId, doneOn }: LogTableTop,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<LogTableTopResult> {
	if (agentCode === null) return { ok: false, reason: "no_agent_code" };
	const refused = refuseActivityDate(doneOn, today);
	if (refused) return refused;
	const [own] = await db
		.select({ id: recruit.id })
		.from(recruit)
		.where(and(eq(recruit.id, recruitId), eq(recruit.invitedBy, agentCode)))
		.limit(1);
	if (own === undefined) return { ok: false, reason: "unknown_recruit" };
	const inserted = await db
		.insert(recruitItem)
		.values({
			recruitId,
			itemId: CAREER_PREVIEW_ITEM,
			doneOn,
			via: "table-top",
		})
		.onConflictDoNothing()
		.returning({ itemId: recruitItem.itemId });
	if (inserted.length === 0) return { ok: false, reason: "already_done" };
	const group = "career-preview";
	return {
		ok: true,
		completedGroup: (await isGroupComplete(db, recruitId, group, today))
			? group
			: null,
	};
}

/** every item of the group the recruit's route owes is done */
async function isGroupComplete(
	db: Db,
	recruitId: string,
	groupId: RecruitmentGroup,
	today: string,
): Promise<boolean> {
	const page = await readRecruit(db, recruitId, today);
	const group = page?.groups.find((one) => one.id === groupId);
	if (page === null || group === undefined) return false;
	return group.items.every(
		(item) => item.done || !isOwed(item, page.examRoute),
	);
}

export interface UntickRecruitItem extends ComposeAs, RecruitItemRef {}

export type UntickRecruitItemResult =
	| { ok: true }
	| SeatRefusal
	| UnknownRecruit
	| UnknownItem
	| CodingRefusal;

/** a mis-tick corrected: the record goes, and no history is kept. an item not done stays not done */
export async function untickRecruitItem(
	db: Db,
	untick: UntickRecruitItem,
): Promise<UntickRecruitItemResult> {
	const seat = refuseSeat(untick.actor);
	if (seat) return seat;
	const item = await readTarget(db, untick);
	if (!item.ok) return item;
	const coding = refuseCoding(item.kind);
	if (coding) return coding;
	await db.delete(recruitItem).where(theRow(untick));
	return { ok: true };
}

export interface SetRecruitExamRoute extends ComposeAs {
	recruitId: string;
	/** null clears it; every item stays shown whatever the route */
	route: ExamRoute | null;
}

export type SetRecruitExamRouteResult =
	| { ok: true }
	| SeatRefusal
	| UnknownRecruit;

export async function setRecruitExamRoute(
	db: Db,
	change: SetRecruitExamRoute,
): Promise<SetRecruitExamRouteResult> {
	const seat = refuseSeat(change.actor);
	if (seat) return seat;
	const updated = await db
		.update(recruit)
		.set({ examRoute: change.route })
		.where(eq(recruit.id, change.recruitId))
		.returning({ id: recruit.id });
	return updated.length === 0
		? { ok: false, reason: "unknown_recruit" }
		: { ok: true };
}

export interface SetRecruitAgentCode extends ComposeAs {
	recruitId: string;
	/** null clears it, and with it the *agent code* item */
	agentCode: string | null;
}

export type SetRecruitAgentCodeResult =
	| { ok: true }
	| SeatRefusal
	| UnknownRecruit
	/** another recruit holds the code: `holder` is who, to name on the screen */
	| {
			ok: false;
			reason: "agent_code_taken";
			holder: { id: string; name: string };
	  }
	/** a seat already carries the code, so it is somebody already in the unit */
	| { ok: false; reason: "agent_code_is_a_seat"; seat: { name: string } }
	/** made an agent: the code is their seat's now, and stays as it was converted */
	| { ok: false; reason: "already_a_seat" };

/**
 * the code the recruit was given once coded; *date coded* then reads the agent list through it.
 * the unique index is what refuses a code another recruit holds, so two admins typing one code
 * at once land one of them
 */
export async function setRecruitAgentCode(
	db: Db,
	change: SetRecruitAgentCode,
): Promise<SetRecruitAgentCodeResult> {
	const refused = refuseSeat(change.actor);
	if (refused) return refused;
	const code = change.agentCode;
	const [[held], [seat]] = await Promise.all([
		db
			.select({ role: user.role })
			.from(recruit)
			.leftJoin(user, eq(user.id, recruit.userId))
			.where(eq(recruit.id, change.recruitId))
			.limit(1),
		code === null
			? []
			: db
					.select({ name: user.name })
					.from(user)
					.where(eq(user.agentCode, code))
					.limit(1),
	]);
	if (held === undefined) return { ok: false, reason: "unknown_recruit" };
	// before the seat check: their own seat carries the code once converted
	if (held.role !== null && held.role !== "recruit") {
		return { ok: false, reason: "already_a_seat" };
	}
	if (seat) return { ok: false, reason: "agent_code_is_a_seat", seat };
	try {
		const updated = await db
			.update(recruit)
			.set({ agentCode: code })
			.where(eq(recruit.id, change.recruitId))
			.returning({ id: recruit.id });
		return updated.length === 0
			? { ok: false, reason: "unknown_recruit" }
			: { ok: true };
	} catch (error) {
		const holder =
			code !== null && isUniqueViolation(error)
				? await recruitHolding(db, code)
				: undefined;
		if (holder === undefined) throw error;
		return { ok: false, reason: "agent_code_taken", holder };
	}
}

const recruitHolding = async (db: Db, agentCode: string) =>
	(
		await db
			.select({ id: recruit.id, name: recruitName })
			.from(recruit)
			.leftJoin(user, eq(user.id, recruit.userId))
			.where(eq(recruit.agentCode, agentCode))
			.limit(1)
	)[0];

interface RecruitItemRef {
	recruitId: string;
	itemId: string;
}

/** the item a tick or an untick names, once both it and the recruit are known */
async function readTarget(
	db: Db,
	{ recruitId, itemId }: RecruitItemRef,
): Promise<
	| { ok: true; kind: JourneyItemKind; group: RecruitmentGroup }
	| UnknownRecruit
	| UnknownItem
> {
	const [[held], [item]] = await Promise.all([
		db
			.select({ id: recruit.id })
			.from(recruit)
			.where(eq(recruit.id, recruitId))
			.limit(1),
		db
			.select({ kind: journeyItem.kind, group: journeyItem.funnelGroup })
			.from(journeyItem)
			.where(eq(journeyItem.id, itemId))
			.limit(1),
	]);
	if (held === undefined) return { ok: false, reason: "unknown_recruit" };
	if (item === undefined) return { ok: false, reason: "unknown_item" };
	return { ok: true, ...item };
}

const theRow = ({ recruitId, itemId }: RecruitItemRef) =>
	and(eq(recruitItem.recruitId, recruitId), eq(recruitItem.itemId, itemId));

const refuseCoding = (kind: JourneyItemKind): CodingRefusal | undefined => {
	if (kind === "coded-on") return { ok: false, reason: "from_import" };
	if (kind === "agent-code") return { ok: false, reason: "set_by_agent_code" };
	return undefined;
};

function refuseTickShape(
	kind: JourneyItemKind,
	{ doneOn, receiptNumber }: Pick<TickRecruitItem, "doneOn" | "receiptNumber">,
): TickShapeRefusal | undefined {
	switch (kind) {
		case "coded-on":
		case "agent-code":
			return refuseCoding(kind);
		case "payment":
			if (doneOn === undefined) return { ok: false, reason: "date_required" };
			if (receiptNumber === undefined) {
				return { ok: false, reason: "receipt_required" };
			}
			return undefined;
		case "dated":
		case "tick":
			if (receiptNumber !== undefined) {
				return { ok: false, reason: "receipt_not_taken" };
			}
			if (kind === "dated" && doneOn === undefined) {
				return { ok: false, reason: "date_required" };
			}
			return undefined;
	}
}
