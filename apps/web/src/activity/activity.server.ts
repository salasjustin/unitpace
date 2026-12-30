import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	lt,
	lte,
	notExists,
	or,
	type SQLWrapper,
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { CountingSeat } from "@/auth/seat";
import { ensureAgentRows } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	type ApproachPurpose,
	activity,
	activityType,
	activityVariant,
	activityVariantChoice,
	type FunnelStep,
	type RecordedBy,
} from "@/db/schema";
import type { DateSpan } from "@/home/unit-activity.server";
import { isInOpenMonth } from "@/lib/manila-month";
import { MAX_APPROACHES_PER_DAY } from "./activity-inputs";
import {
	APPROACH_KINDS,
	type ApproachDeltas,
	type ApproachKind,
	type ApproachTally,
	approachKindOf,
	approachPurposeOf,
	type ClientStep,
	isClientStep,
	PRACTICE_MEETING,
	PRACTICE_MEETING_WITH_A_SENIOR_AGENT,
} from "./funnels";

/**
 * what happened: one of the sales funnel's built-in steps, or one of the unit's own activities with
 * the variants it was logged with — one per axis the activity asks about, so *Post* carries two.
 * a funnel step is not catalogue data and has no variants
 */
export type ActivityWhat =
	| {
			funnelStep: FunnelStep;
			/** the client the move is on: every step but *approached* needs one, and it needs none */
			clientId?: string;
			/** what the approach was for; left out on a plain approach, and refused on every other step */
			purpose?: ApproachPurpose;
			activityTypeId?: never;
			variantIds?: never;
	  }
	| {
			funnelStep?: never;
			clientId?: never;
			purpose?: never;
			activityTypeId: string;
			variantIds?: string[];
	  };

export interface ActivityDraft {
	agentCode: string;
	/** manila calendar date, yyyy-mm-dd */
	date: string;
	what: ActivityWhat;
	/**
	 * the source, never the caller's to claim: an agent's own screen says `agent`, a client's move
	 * `client_move`, the um's tick list `unit`. it is decided where the seat is known
	 */
	recordedBy: RecordedBy;
	/** the agent tagged as having helped, whose *helped* activity is this row read from their side */
	helpedBy?: string;
}

/** one activity as the current view holds it */
export interface ActivityRow {
	id: string;
	date: string;
	funnelStep: FunnelStep | null;
	/** the approach's own tag, null everywhere else; it narrows a report and is never worth points */
	purpose: ApproachPurpose | null;
	activityTypeId: string | null;
	recordedBy: RecordedBy;
	variantIds: string[];
	/** null on a credit row too: the helper is told they helped, never on whom */
	clientId: string | null;
	helpedBy: string | null;
	/**
	 * true when the row is in this window as that agent's helper credit rather than as their own
	 * activity — the *helped* event, derived from the tag instead of written beside it
	 */
	helperCredit: boolean;
}

/**
 * the same row as a read of the table answers with it, carrying what only the table knows: the
 * clock the row was written at, and whose day it is on — this agent's, unless the row is here as
 * their helper credit
 */
export interface WindowRow extends ActivityRow {
	recordedAt: Date;
	ownedBy: string;
}

/** a day still to come was never logged; the open month is the rule the day-lock enforces today */
export type WriteRefusal =
	| { ok: false; reason: "future_day" }
	| { ok: false; reason: "month_closed" };

/**
 * what the row itself cannot be. `client_pairing` is one reason for both directions of one rule —
 * a funnel step on a person needs that person, and an approach carries none. `not_creditable` is a
 * helper tag on anything but a presentation or a practice meeting, the agent's own code included.
 * `unit_activity` is an agent reaching for a row the unit records: it lands on their day from the
 * um's tick list and they can neither add nor remove one. `purpose_needs_approach` is the tag on
 * anything but an approach — the rule lives here rather than in a check constraint, because sqlite
 * can only add one by rebuilding the table and this one is never rebuilt (t3, t4)
 */
type ShapeRefusal =
	| { ok: false; reason: "client_pairing" }
	| { ok: false; reason: "not_creditable" }
	| { ok: false; reason: "purpose_needs_approach" }
	| { ok: false; reason: "unit_activity" };

/**
 * the row is not this agent's, or not there at all. one reason for both: an id answered with
 * *exists, but not yours* tells a caller about another agent's day
 */
type OwnRefusal =
	| { ok: false; reason: "unknown_activity" }
	/** a later row already replaced it, so a second correction would fork the chain */
	| { ok: false; reason: "already_superseded" };

/** what a draft is refused for before a row exists, whoever writes that row */
export type DraftRefusal = WriteRefusal | ShapeRefusal;

export type RecordResult = { ok: true; activity: ActivityRow } | DraftRefusal;

export type CorrectResult =
	| { ok: true; activity: ActivityRow }
	| WriteRefusal
	| ShapeRefusal
	| OwnRefusal;

export type RemoveResult =
	| { ok: true }
	| WriteRefusal
	| ShapeRefusal
	| OwnRefusal;

export interface ActivityCorrection {
	/** the seat's own code: a correction never moves an activity to another agent */
	agentCode: string;
	activityId: string;
	date: string;
	what: ActivityWhat;
	/** left out to take the tag off, which takes the helper's credit with it */
	helpedBy?: string;
}

/**
 * writes one activity for one agent's manila day. a past day inside the open month is the agent's
 * to log, exactly as it is theirs to correct (plan/activity-record/brief.md §The agent's day), so
 * the only refusals are a day still to come and a month nobody reopens
 */
export async function recordActivity(
	db: Db,
	draft: ActivityDraft,
	today: string,
): Promise<RecordResult> {
	const refusal = await refuseActivityDraft(db, draft, today);
	if (refusal) return refusal;
	const write = activityWriteFor(draft);
	await writeActivities(db, [write]);
	return { ok: true, activity: rowOf(write) };
}

/**
 * every refusal a draft earns before anything is written — the day, the row's own shape, and an
 * agent reaching for the unit's activity. exported for the one caller that writes the row itself
 * rather than through `recordActivity`: a client's funnel move, whose write carries a guard of its
 * own (`moveClient`). the rules stay this module's single set either way
 */
export async function refuseActivityDraft(
	db: Db,
	draft: ActivityDraft,
	today: string,
): Promise<DraftRefusal | undefined> {
	return (
		refuseActivityDate(draft.date, today) ??
		refuseShape(draft.what, draft.agentCode, draft.helpedBy) ??
		(await refuseUnitActivity(db, draft.what, draft.recordedBy))
	);
}

/** the row a draft will stand as, id and all, before any statement names it */
export const activityWriteFor = (draft: ActivityDraft): ActivityWrite => ({
	id: crypto.randomUUID(),
	agentCode: draft.agentCode,
	date: draft.date,
	recordedBy: draft.recordedBy,
	helpedBy: draft.helpedBy ?? null,
	...asColumns(draft.what),
	supersedesId: null,
	removal: false,
});

/**
 * replaces an earlier activity with a new row carrying the corrected values. the earlier row is
 * never updated and never deleted — it is superseded, and the window read answers the current view
 * (plan/activity-record/activities.md §Derived: a correction is a later event that supersedes an
 * earlier one; the first is never erased)
 */
export async function correctActivity(
	db: Db,
	correction: ActivityCorrection,
	today: string,
): Promise<CorrectResult> {
	const original = await readActivityFor(
		db,
		correction.agentCode,
		correction.activityId,
	);
	if (original === undefined) return { ok: false, reason: "unknown_activity" };
	if (original.supersededBy !== null) {
		return { ok: false, reason: "already_superseded" };
	}
	// both ends of the move: a row in a closed month is nobody's to touch, and nothing moves into one
	const refusal =
		refuseActivityDate(original.date, today) ??
		refuseUnitRow(original) ??
		// the corrected row answers every rule its first write did, the catalogue's among them: an
		// agent naming the unit's *Attend* here would be minting attendance nobody ticked them for.
		// the recorder is the original's, so the unit's own row is asked nothing an agent's is not
		(await refuseActivityDraft(
			db,
			{
				agentCode: correction.agentCode,
				date: correction.date,
				what: correction.what,
				recordedBy: original.recordedBy,
				helpedBy: correction.helpedBy,
			},
			today,
		));
	if (refusal) return refusal;
	const write: ActivityWrite = {
		id: crypto.randomUUID(),
		agentCode: correction.agentCode,
		date: correction.date,
		// the source is the event's, not the corrector's: fixing a row doesn't change who caused it
		recordedBy: original.recordedBy,
		// the tag is the correction's: left out, the helper's credit goes with the row it hung off
		helpedBy: correction.helpedBy ?? null,
		...asColumns(correction.what),
		supersedesId: correction.activityId,
		removal: false,
	};
	await writeActivities(db, [write]);
	return { ok: true, activity: rowOf(write) };
}

/**
 * takes an activity out of the current view by the same mechanism a correction uses: a later row
 * that supersedes it and stands in for nothing. nothing is deleted
 */
export async function removeActivity(
	db: Db,
	removal: { agentCode: string; activityId: string },
	today: string,
): Promise<RemoveResult> {
	const original = await readActivityFor(
		db,
		removal.agentCode,
		removal.activityId,
	);
	if (original === undefined) return { ok: false, reason: "unknown_activity" };
	if (original.supersededBy !== null) {
		return { ok: false, reason: "already_superseded" };
	}
	const refusal =
		refuseActivityDate(original.date, today) ?? refuseUnitRow(original);
	if (refusal) return refusal;
	await writeActivities(db, [removalRowFor(original, removal)]);
	return { ok: true };
}

/**
 * one agent's activities over a window, oldest first, as the current view holds them: a superseded
 * row and a removal are both gone from it, and the row that replaced them stands in their place.
 * each row's variants come back in the catalogue's order, whatever order they were logged in.
 *
 * the rows tagging this agent as the helper come with them, marked `helperCredit` — the *helped*
 * event is derived from the tag rather than written beside it, so it cannot be minted alone and it
 * leaves when the row it hangs off does
 */
export async function readActivityWindow(
	db: Db,
	agentCode: string,
	span: DateSpan,
): Promise<WindowRow[]> {
	const rows = await db
		.select({
			id: activity.id,
			ownedBy: activity.agentCode,
			date: activity.activityDate,
			funnelStep: activity.funnelStep,
			purpose: activity.purpose,
			activityTypeId: activity.activityTypeId,
			recordedBy: activity.recordedBy,
			clientId: activity.clientId,
			helpedBy: activity.helpedBy,
			recordedAt: activity.recordedAt,
			variantId: activityVariantChoice.variantId,
		})
		.from(activity)
		// left-joined: most activities carry no variant at all, and a funnel step never can
		.leftJoin(
			activityVariantChoice,
			eq(activityVariantChoice.activityId, activity.id),
		)
		.leftJoin(
			activityVariant,
			eq(activityVariant.id, activityVariantChoice.variantId),
		)
		.where(
			and(
				inCurrentView(db, agentCode),
				gte(activity.activityDate, span.start),
				lte(activity.activityDate, span.end),
			),
		)
		// the id breaks a tie: two rows written in the same millisecond still group together below
		.orderBy(
			asc(activity.activityDate),
			asc(activity.recordedAt),
			asc(activity.id),
			asc(activityVariant.sortOrder),
		);

	const activities: WindowRow[] = [];
	for (const row of rows) {
		let found = activities.at(-1);
		if (found?.id !== row.id) {
			const helperCredit = row.ownedBy !== agentCode;
			found = {
				id: row.id,
				date: row.date,
				recordedAt: row.recordedAt,
				ownedBy: row.ownedBy,
				funnelStep: row.funnelStep,
				purpose: row.purpose,
				activityTypeId: row.activityTypeId,
				recordedBy: row.recordedBy,
				variantIds: [],
				// the helper is told they helped, never on whom: the client stays the owner's
				clientId: helperCredit ? null : row.clientId,
				helpedBy: row.helpedBy,
				helperCredit,
			};
			activities.push(found);
		}
		if (row.variantId !== null) found.variantIds.push(row.variantId);
	}
	return activities;
}

/**
 * the rows one agent's window holds, whatever day they are on: their own and the ones crediting
 * them as the helper, a superseded row and a removal left out. every read of an agent's activities
 * is built on this one predicate, which is where credit is known to be derived from `helped_by`
 * rather than stored — a read that goes to the table by `agent_code` misses it in silence
 */
const inCurrentView = (db: Db, agentCode: string) =>
	and(
		or(eq(activity.agentCode, agentCode), eq(activity.helpedBy, agentCode)),
		eq(activity.removal, false),
		notSuperseded(db),
	);

/**
 * the whole unit's activities through one day, as the current view holds them: one row per
 * activity, carrying both the agent it belongs to and the agent it credits. the counts the Sales tab
 * draws are summed off these in one pass rather than one window read per seat, which at forty
 * seats would be forty queries and would pass d1's bound-parameter ceiling on the codes alone.
 *
 * a read over `agent_code` alone misses a helper's borrowed credit, which is derived from
 * `helped_by` rather than stored — so the column comes back and the caller attributes both sides,
 * as `readActivityWindow` does for one agent
 */
export const unitWindow = (db: Db, through: string, from?: string) =>
	db
		.select({
			date: activity.activityDate,
			agentCode: activity.agentCode,
			helpedBy: activity.helpedBy,
			funnelStep: activity.funnelStep,
			recordedBy: activity.recordedBy,
		})
		.from(activity)
		.where(
			and(
				from === undefined ? undefined : gte(activity.activityDate, from),
				lte(activity.activityDate, through),
				eq(activity.removal, false),
				notSuperseded(db),
			),
		);

/**
 * the days before `before` that one agent's window holds an event on, newest first and at most
 * `limit` of them. History pages by these rather than by calendar day: a day carrying nothing has
 * no event to read and, since the correction is now per event, nothing to offer either
 */
export async function readActivityDatesBefore(
	db: Db,
	agentCode: string,
	before: string,
	limit: number,
): Promise<string[]> {
	const rows = await db
		.selectDistinct({ date: activity.activityDate })
		.from(activity)
		.where(and(inCurrentView(db, agentCode), lt(activity.activityDate, before)))
		.orderBy(desc(activity.activityDate))
		.limit(limit);
	return rows.map((row) => row.date);
}

/**
 * the agent's own approaches on one day under each kind, oldest first — the order a take-back drops
 * from the end of. read through the window, so it is the current view: a corrected or removed
 * approach is no part of it. the borrowed rows are left out, and a credit row is never an approach
 * anyway — the tag hangs off a presentation or a practice meeting alone
 */
async function approachesOn(
	db: Db,
	agentCode: string,
	date: string,
): Promise<Record<ApproachKind, WindowRow[]>> {
	const rows = await readActivityWindow(db, agentCode, {
		start: date,
		end: date,
	});
	const byKind: Record<ApproachKind, WindowRow[]> = {
		plain: [],
		sell: [],
		hire: [],
		invite: [],
	};
	for (const row of rows)
		if (row.funnelStep === "approached" && !row.helperCredit)
			byKind[approachKindOf(row.purpose)].push(row);
	return byKind;
}

const tallyOf = (byKind: Record<ApproachKind, WindowRow[]>): ApproachTally => ({
	plain: byKind.plain.length,
	sell: byKind.sell.length,
	hire: byKind.hire.length,
	invite: byKind.invite.length,
});

/** one day's approaches as home counts them, from the activities themselves */
export async function readApproachTally(
	db: Db,
	agentCode: string,
	date: string,
): Promise<ApproachTally> {
	return tallyOf(await approachesOn(db, agentCode, date));
}

export type ApproachAdjustResult =
	| { ok: true; approaches: ApproachTally }
	| WriteRefusal
	/** the day already holds as many approaches as a day holds; a take-back is never refused it */
	| { ok: false; reason: "day_full" };

/**
 * moves one day's approaches by what a burst of taps added up to: a count writes that many approach
 * rows carrying the button's tag, a negative takes that many of the kind back out, and the answer is
 * the day as the table now holds it. the whole burst goes in one batch, so a hold-to-repeat costs
 * one write and not one per tap, and a burst that would carry the day past
 * `MAX_APPROACHES_PER_DAY` is refused whole rather than part-written.
 *
 * there is no purpose to refuse here — every row this writes is an approach, the one step a tag
 * belongs on
 */
export async function adjustApproaches(
	db: Db,
	agentCode: string,
	adjustment: { date: string; deltas: ApproachDeltas },
	today: string,
): Promise<ApproachAdjustResult> {
	const refusal = refuseActivityDate(adjustment.date, today);
	if (refusal) return refusal;
	const standing = await approachesOn(db, agentCode, adjustment.date);
	const approaches = tallyOf(standing);
	const writes: ActivityWrite[] = [];
	for (const kind of APPROACH_KINDS) {
		const step = adjustment.deltas[kind] ?? 0;
		if (step > 0) {
			for (let tap = 0; tap < step; tap += 1)
				writes.push(approachWrite(agentCode, adjustment.date, kind));
			approaches[kind] += step;
		} else if (step < 0) {
			// from the newest end, and only what is there: an undo of what is already gone is none
			const takenBack = standing[kind].slice(step);
			for (const row of takenBack)
				writes.push(removalRowFor(row, { agentCode, activityId: row.id }));
			approaches[kind] -= takenBack.length;
		}
	}
	const total = APPROACH_KINDS.reduce((sum, kind) => sum + approaches[kind], 0);
	const adding = APPROACH_KINDS.reduce(
		(sum, kind) => sum + Math.max(adjustment.deltas[kind] ?? 0, 0),
		0,
	);
	// only a burst that adds rows can fill a day, so an undo lands even on one already at the ceiling
	if (adding > 0 && total > MAX_APPROACHES_PER_DAY)
		return { ok: false, reason: "day_full" };
	await writeActivities(db, writes);
	return { ok: true, approaches };
}

/** the seat's own burst, refused when it carries no agent code */
export async function adjustApproachesAs(
	db: Db,
	seat: CountingSeat,
	adjustment: { date: string; deltas: ApproachDeltas },
	today: string,
): Promise<ApproachAdjustResult | { ok: false; reason: "no_agent_code" }> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	return adjustApproaches(db, seat.agentCode, adjustment, today);
}

/** one tap: the agent's own screen recorded it, and the kind pressed is the whole of the tag */
const approachWrite = (
	agentCode: string,
	date: string,
	kind: ApproachKind,
): ActivityWrite => ({
	id: crypto.randomUUID(),
	agentCode,
	date,
	recordedBy: "agent",
	funnelStep: "approached",
	purpose: approachPurposeOf(kind),
	activityTypeId: null,
	clientId: null,
	helpedBy: null,
	variantIds: [],
	supersedesId: null,
	removal: false,
});

/** one funnel move as a client's own timeline holds it */
export interface ClientMove {
	/** the activity the move is, which is what a correction or a removal names it by */
	id: string;
	clientId: string;
	step: ClientStep;
	date: string;
	/** the helper a presentation credits; null on an untagged one and on every other step */
	helpedBy: string | null;
}

/**
 * the funnel moves on one client, or on every client of one agent or of the agents a subquery
 * names, oldest first and as the current view holds them, and only those dated before `before`
 * where it is given. scoped by the owner's agent code rather than by a list of client ids: a
 * client's moves are recorded on the agent who owns them, so a long list never reaches d1's 100
 * bound parameters
 */
export async function readClientMoves(
	db: Db,
	scope:
		| { agentCode: string }
		| { clientId: string }
		| { agentCodeIn: SQLWrapper },
	before?: string,
): Promise<ClientMove[]> {
	const rows = await db
		.select({
			id: activity.id,
			clientId: activity.clientId,
			step: activity.funnelStep,
			date: activity.activityDate,
			helpedBy: activity.helpedBy,
		})
		.from(activity)
		.where(
			and(
				"agentCode" in scope
					? eq(activity.agentCode, scope.agentCode)
					: "agentCodeIn" in scope
						? inArray(activity.agentCode, scope.agentCodeIn)
						: eq(activity.clientId, scope.clientId),
				before === undefined ? undefined : lt(activity.activityDate, before),
				isNotNull(activity.clientId),
				eq(activity.removal, false),
				notSuperseded(db),
			),
		)
		.orderBy(asc(activity.activityDate), asc(activity.recordedAt));

	return rows.flatMap((row) =>
		row.clientId !== null && isClientStep(row.step)
			? [{ ...row, clientId: row.clientId, step: row.step }]
			: [],
	);
}

/** the same table again, so a row can be asked what replaced it */
const superseding = alias(activity, "superseding");

/**
 * the current view's other half: nothing later points at this row. built through the query builder
 * rather than a raw template — an aliased table interpolated into `sql` renders as the alias alone,
 * and the subquery looks for a table called `superseding`
 */
export const notSuperseded = (db: Db) =>
	notExists(
		db
			.select({ one: sql`1` })
			.from(superseding)
			.where(eq(superseding.supersedesId, activity.id)),
	);

interface OwnActivity {
	date: string;
	funnelStep: FunnelStep | null;
	purpose: ApproachPurpose | null;
	activityTypeId: string | null;
	recordedBy: RecordedBy;
	clientId: string | null;
	helpedBy: string | null;
	/** the row that already replaced this one, or null while it is still the current view's */
	supersededBy: string | null;
}

/**
 * what a removal row copies from the row it takes out of the current view — the window's rows carry
 * it too, so an approach read back can be taken out without a second read of the one row
 */
type RemovableActivity = Omit<OwnActivity, "supersededBy">;

/** the same activity with the two columns a batch needs to tell one row from another */
export interface IdentifiedActivity extends OwnActivity {
	id: string;
	agentCode: string;
}

/**
 * the activities a batch of writes is about to replace, in one query rather than one read apiece: a
 * room's worth of ids is one statement well inside d1's 100 bound parameters, where a read per row
 * would be a round trip per attendee. a removal row is left out — it stands in for nothing, so it
 * is not a row a caller corrects or removes a second time
 */
export async function readActivitiesByIds(
	db: Db,
	activityIds: readonly string[],
): Promise<IdentifiedActivity[]> {
	if (activityIds.length === 0) return [];
	const rows = await db
		.select({
			id: activity.id,
			agentCode: activity.agentCode,
			date: activity.activityDate,
			funnelStep: activity.funnelStep,
			purpose: activity.purpose,
			activityTypeId: activity.activityTypeId,
			recordedBy: activity.recordedBy,
			clientId: activity.clientId,
			helpedBy: activity.helpedBy,
			supersededBy: superseding.id,
		})
		.from(activity)
		.leftJoin(superseding, eq(superseding.supersedesId, activity.id))
		.where(
			and(inArray(activity.id, [...activityIds]), eq(activity.removal, false)),
		);

	// one answer per id, held here rather than in a reader's memory of the schema: the unique index
	// on `supersedes_id` is what limits the join to a single superseding row, and a row saying it was
	// replaced outranks one saying it was not, so relaxing that index cannot fork this read
	const byId = new Map<string, IdentifiedActivity>();
	for (const row of rows) {
		const seen = byId.get(row.id);
		if (seen === undefined || seen.supersededBy === null) byId.set(row.id, row);
	}
	return [...byId.values()];
}

/**
 * one agent's activity, for a write about to replace it. scoped to the agent whose day it is, which
 * is what makes *exists, but not yours* unanswerable
 */
export const readActivityFor = async (
	db: Db,
	agentCode: string,
	activityId: string,
): Promise<IdentifiedActivity | undefined> =>
	(await readActivitiesByIds(db, [activityId])).find(
		(row) => row.agentCode === agentCode,
	);

/**
 * the union as the nullable columns hold it: the check constraint pairs the first two, and the
 * write path is what holds a purpose to an approach
 */
export const asColumns = (what: ActivityWhat) => ({
	funnelStep: what.funnelStep ?? null,
	purpose: what.purpose ?? null,
	activityTypeId: what.activityTypeId ?? null,
	clientId: what.clientId ?? null,
	// the choice table's key is the pair, so one variant named twice is the one choice it is rather
	// than a batch that fails whole
	variantIds: [...new Set(what.variantIds ?? [])],
});

/** the open-month rule `isCorrectableDay` asks for the screens, for a day being written */
export function refuseActivityDate(
	date: string,
	today: string,
): WriteRefusal | undefined {
	if (date > today) return { ok: false, reason: "future_day" };
	if (!isInOpenMonth(date, today)) return { ok: false, reason: "month_closed" };
	return undefined;
}

/**
 * what the row cannot be, whatever day it is on: a funnel move on a person without that person (or
 * an approach with one), a purpose on anything but an approach, and a helper tag on anything but a
 * presentation or a practice meeting with a senior agent.
 * helper credit is uncapped and it is minted nowhere else — the tag is the whole of it (ticket t3,
 * lead 2026-09-23)
 */
function refuseShape(
	what: ActivityWhat,
	agentCode: string,
	helpedBy: string | undefined,
): ShapeRefusal | undefined {
	if (isClientStep(what.funnelStep ?? null) !== (what.clientId !== undefined)) {
		return { ok: false, reason: "client_pairing" };
	}
	if (what.purpose !== undefined && what.funnelStep !== "approached") {
		return { ok: false, reason: "purpose_needs_approach" };
	}
	if (helpedBy === undefined) return undefined;
	const creditable =
		what.funnelStep === "presented" ||
		(what.activityTypeId === PRACTICE_MEETING &&
			(what.variantIds?.includes(PRACTICE_MEETING_WITH_A_SENIOR_AGENT) ??
				false));
	// nobody helps themselves: the credit would be the agent's own to mint, one row at a time
	return creditable && helpedBy !== agentCode
		? undefined
		: { ok: false, reason: "not_creditable" };
}

/**
 * an agent reaching for an activity the unit records. the catalogue says whose each one is, and the
 * um's tick list is the only way one lands on a day (brief.md §Funnels, categories and who logs
 * what) — otherwise an agent logs their own attendance and is ticked by nobody
 */
async function refuseUnitActivity(
	db: Db,
	what: ActivityWhat,
	recordedBy: RecordedBy,
): Promise<ShapeRefusal | undefined> {
	if (what.activityTypeId === undefined || recordedBy === "unit")
		return undefined;
	return (await catalogueRecorder(db, what.activityTypeId)) === "unit"
		? { ok: false, reason: "unit_activity" }
		: undefined;
}

/** the same rule for a row already written: the unit's is the unit's to correct and to remove */
const refuseUnitRow = (original: OwnActivity): ShapeRefusal | undefined =>
	original.recordedBy === "unit"
		? { ok: false, reason: "unit_activity" }
		: undefined;

/** who the catalogue says records an activity, or undefined where no such activity exists */
export async function catalogueRecorder(
	db: Db,
	activityTypeId: string,
): Promise<RecordedBy | undefined> {
	const rows = await db
		.select({ recordedBy: activityType.recordedBy })
		.from(activityType)
		.where(eq(activityType.id, activityTypeId))
		.limit(1);
	return rows[0]?.recordedBy;
}

export interface ActivityWrite extends ReturnType<typeof asColumns> {
	id: string;
	agentCode: string;
	date: string;
	recordedBy: RecordedBy;
	helpedBy: string | null;
	supersedesId: string | null;
	removal: boolean;
}

/**
 * the later row that takes an activity out of the current view: it says what it removed, which is
 * what keeps it a row and not a flag on one. the helper tag goes with it — the credit is that row
 * read from the helper's side, and the current view holds no removal row. the variants do not: the
 * row stands in for nothing, so there is nothing for one to describe
 */
export const removalRowFor = (
	original: RemovableActivity,
	removal: { agentCode: string; activityId: string },
): ActivityWrite => ({
	id: crypto.randomUUID(),
	agentCode: removal.agentCode,
	date: original.date,
	recordedBy: original.recordedBy,
	funnelStep: original.funnelStep,
	purpose: original.purpose,
	activityTypeId: original.activityTypeId,
	clientId: original.clientId,
	helpedBy: original.helpedBy,
	variantIds: [],
	supersedesId: removal.activityId,
	removal: true,
});

/** the row a write will stand as, which is what its caller answers with */
export const rowOf = (write: ActivityWrite): ActivityRow => ({
	id: write.id,
	date: write.date,
	funnelStep: write.funnelStep,
	purpose: write.purpose,
	activityTypeId: write.activityTypeId,
	recordedBy: write.recordedBy,
	variantIds: write.variantIds,
	clientId: write.clientId,
	helpedBy: write.helpedBy,
	// the row as its own agent's, which is the side a write is always made from
	helperCredit: false,
});

/**
 * d1 binds at most 100 parameters per statement and drizzle names every column of the table it
 * inserts into, so a room's worth of rows is chunked rather than sent as one long insert. under
 * the ceiling each table's bound parameters a row allow — activity 12, the choice table 2, agent 1:
 * an agent row carries only its code, and drizzle writes a literal null for a column given no value
 */
const ROWS_PER_INSERT = { activity: 8, agent: 12, variantChoice: 40 };

const chunk = <T>(items: readonly T[], size: number): T[][] =>
	items.reduce<T[][]>((chunks, item) => {
		const last = chunks.at(-1);
		if (last === undefined || last.length === size) chunks.push([item]);
		else last.push(item);
		return chunks;
	}, []);

/**
 * every row and its variant choices in one batch, which is the transaction on d1 — so a unit event
 * ticking a room writes once and not once per agent. the agent rows lead it: activity references
 * the code, and a code can reach a seat without the invite path's agent row behind it
 */
export async function writeActivities(
	db: Db,
	writes: readonly ActivityWrite[],
): Promise<void> {
	if (writes.length === 0) return;
	const codes = [
		...new Set(
			writes.flatMap((write) =>
				write.helpedBy === null
					? [write.agentCode]
					: [write.agentCode, write.helpedBy],
			),
		),
	];
	const choices = writes.flatMap((write) =>
		write.variantIds.map((variantId) => ({ activityId: write.id, variantId })),
	);
	const statements = [
		...chunk(codes, ROWS_PER_INSERT.agent).map((batch) =>
			ensureAgentRows(db, batch),
		),
		...chunk(writes, ROWS_PER_INSERT.activity).map((batch) =>
			db.insert(activity).values(
				batch.map(({ variantIds: _, date, ...columns }) => ({
					...columns,
					activityDate: date,
				})),
			),
		),
		...chunk(choices, ROWS_PER_INSERT.variantChoice).map((batch) =>
			db.insert(activityVariantChoice).values(batch),
		),
	];
	// the batch's type wants a first statement it can read the result shape from
	await db.batch(statements as [(typeof statements)[number]]);
}
