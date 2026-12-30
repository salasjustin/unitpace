import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { mayLogUnitActivity } from "@/auth/seat-rules";
import type { Db } from "@/db/client";
import {
	activity,
	activityType,
	activityVariant,
	activityVariantChoice,
	agent,
	type SeatRole,
	user,
} from "@/db/schema";
import { openMonthStart } from "@/lib/manila-month";
import { type HelperChoice, unitAlphabet } from "@/team/helper-choices";
import { readUnitTeam } from "@/team/team.server";
import {
	type ActivityRow,
	type ActivityWrite,
	asColumns,
	catalogueRecorder,
	notSuperseded,
	readActivitiesByIds,
	readActivityFor,
	refuseActivityDate,
	removalRowFor,
	rowOf,
	type WriteRefusal,
	writeActivities,
} from "./activity.server";
import {
	type CatalogueCategory,
	narrowCatalogue,
	readCatalogue,
} from "./catalogue.server";

/**
 * one attendee of a unit event. the ticks are the attendee's own — *shared my learnings* is one of
 * them, and the um ticks it for whoever shared rather than for the room
 */
export interface UnitEventAttendee {
	agentCode: string;
	variantIds?: string[];
}

/**
 * the um logs the event once and ticks who was there (plan/activity-record/brief.md §Funnels,
 * categories and who logs what). there is no inviter and no guest on it, on any variant, career
 * orientation included: who brought whom is the recruit's own arrival through an agent's link, and
 * the field would be typed by the one person in the room with nothing to gain from getting it right
 * (decisions.md §the invite nobody can type honestly)
 */
export interface UnitEventDraft {
	/** the seat logging it; an agent seat is refused, so no agent claims their own attendance */
	actor: SeatRole;
	/** the manila day the event happened on, yyyy-mm-dd */
	date: string;
	activityTypeId: string;
	/** the event's own variants: every attendee's row carries these */
	variantIds?: string[];
	attendees: UnitEventAttendee[];
}

/**
 * `agent_seat` is an agent reaching for the unit's own log. `not_a_unit_activity` is an event named
 * after something the catalogue says an agent records for themselves
 */
type UnitEventRefusal =
	| { ok: false; reason: "agent_seat" }
	| { ok: false; reason: "not_a_unit_activity" }
	| WriteRefusal;

export type UnitEventResult =
	| { ok: true; activities: ActivityRow[] }
	| UnitEventRefusal;

export type UnitEventRemoveResult =
	| { ok: true }
	| UnitEventRefusal
	| { ok: false; reason: "unknown_activity" }
	| { ok: false; reason: "already_superseded" };

/**
 * what *Log a unit activity* offers, and the whole of it: the catalogue narrowed the other way from
 * the agent's own picker — the unit's own (*Attend*, *Unit GC*), in the categories the um composed.
 * the two funnels were never catalogue rows, so no tick list can reach a step
 * (plan/activity-record/brief.md §Funnels, categories and who logs what)
 */
export const readUnitActivities = async (
	db: Db,
): Promise<CatalogueCategory[]> =>
	narrowCatalogue(await readCatalogue(db), "unit");

/**
 * who the tick list offers: every licensed member of the unit in force today, the um among them and
 * nobody left out — the helper picker's own alphabet without its one exclusion, since everyone in
 * the unit either was in the room or was not
 */
export const readUnitAttendees = async (
	db: Db,
	today: string,
): Promise<HelperChoice[]> => unitAlphabet(await readUnitTeam(db, today));

/** one attendee's row inside a logged event: what the screen re-ticks, and what a removal names */
export interface UnitEventTick {
	/** the row on that agent's day; the event carries no id of its own, so this is the only handle */
	activityId: string;
	agentCode: string;
	name: string;
	/** the row's own variants, the event's own among them, in the catalogue's order */
	variantIds: string[];
}

/**
 * one unit event as the screen shows it: a day, the activity logged with the room's own variants,
 * and the room ticked for it. the record holds no event id — nothing on `activity` groups a room,
 * and `recorded_at` is a subsecond clock per row — so the grouping is this read's presentation and a
 * removal takes the activity ids it lists. a group is a day, an activity and the room's variant set
 * (every variant on an unnamed axis; a named axis is the attendee's own and splits nobody off), so
 * an *Attend · KASH session* and an *Attend · career orientation* on one day are two groups, while
 * two rooms logged with the same variants on one day still read as one carrying both rooms' ticks,
 * which is visible rather than a wrong write (ticket t10)
 */
export interface UnitEventGroup {
	date: string;
	activityTypeId: string;
	/** the catalogue's name for it, so the screen names no id */
	activityName: string;
	/** the catalogue's names for the room's variants, in its own order; empty for none */
	variantNames: string[];
	/** the same variants' ids, in the same order: with the day and the activity, the group's identity */
	roomVariantIds: string[];
	ticks: UnitEventTick[];
}

interface RoomVariant {
	id: string;
	name: string;
	sortOrder: number;
}

/** one logged row with the room's variants split from the attendee's own, before it finds its group */
interface LoggedTick {
	date: string;
	activityTypeId: string;
	activityName: string;
	activitySortOrder: number;
	room: RoomVariant[];
	tick: UnitEventTick;
}

/** binary, as sqlite's own `order by` on the id is */
const compareIds = (one: string, other: string): number =>
	one < other ? -1 : one > other ? 1 : 0;

/** the room's variant orders compared in step, so a group reads in the catalogue's order */
function byRoomOrder(one: RoomVariant[], other: RoomVariant[]): number {
	for (let at = 0; at < Math.min(one.length, other.length); at += 1) {
		const step = (one[at]?.sortOrder ?? 0) - (other[at]?.sortOrder ?? 0);
		if (step !== 0) return step;
	}
	return one.length - other.length;
}

/**
 * the unit's own events over the days the open month still holds, newest day first and as the
 * current view holds them: a removed tick is no part of one, which is what lets a second press on a
 * group the um already emptied succeed rather than refuse
 */
export async function readUnitEvents(
	db: Db,
	today: string,
): Promise<UnitEventGroup[]> {
	// the variant's `name` and `sort_order` are aliased in sql so they don't collide with the type's;
	// `id` still repeats (the activity's and the type's), so this read stays out of any `db.batch`
	const rows = await db
		.select({
			activityId: activity.id,
			date: activity.activityDate,
			activityTypeId: activityType.id,
			activityName: activityType.name,
			activitySortOrder: activityType.sortOrder,
			agentCode: activity.agentCode,
			seatName: user.name,
			carrierName: agent.name,
			variantId: activityVariantChoice.variantId,
			variantName: sql<string | null>`${activityVariant.name}`.as(
				"variant_name",
			),
			variantSortOrder: sql<number | null>`${activityVariant.sortOrder}`.as(
				"variant_sort_order",
			),
			variantAxis: activityVariant.axis,
		})
		.from(activity)
		// inner: a row with no activity type is a funnel step, and no funnel step is the unit's to log
		.innerJoin(activityType, eq(activityType.id, activity.activityTypeId))
		.innerJoin(agent, eq(agent.agentCode, activity.agentCode))
		// the seat's own name over the carrier's, as the team table reads it, and the code where
		// neither names them — a seat closed since the event still has a name on its ticks
		.leftJoin(user, eq(user.agentCode, activity.agentCode))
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
				eq(activity.recordedBy, "unit"),
				gte(activity.activityDate, openMonthStart(today)),
				lte(activity.activityDate, today),
				eq(activity.removal, false),
				notSuperseded(db),
			),
		)
		// two categories can hold the same sort order, so the id settles the group; the row's own id
		// then keeps each activity's variant rows together for the walk below
		.orderBy(
			desc(activity.activityDate),
			asc(activityType.sortOrder),
			asc(activityType.id),
			asc(activity.id),
			asc(activityVariant.sortOrder),
		);

	const logged: LoggedTick[] = [];
	for (const row of rows) {
		let last = logged.at(-1);
		if (last?.tick.activityId !== row.activityId) {
			last = {
				date: row.date,
				activityTypeId: row.activityTypeId,
				activityName: row.activityName,
				activitySortOrder: row.activitySortOrder,
				room: [],
				tick: {
					activityId: row.activityId,
					agentCode: row.agentCode,
					name: row.seatName ?? row.carrierName ?? row.agentCode,
					variantIds: [],
				},
			};
			logged.push(last);
		}
		if (row.variantId === null) continue;
		last.tick.variantIds.push(row.variantId);
		if (row.variantAxis === null) {
			last.room.push({
				id: row.variantId,
				name: row.variantName ?? "",
				sortOrder: row.variantSortOrder ?? 0,
			});
		}
	}

	const groups = new Map<string, LoggedTick & { group: UnitEventGroup }>();
	for (const one of logged) {
		const key = [
			one.date,
			one.activityTypeId,
			...one.room.map((variant) => variant.id),
		].join("\t");
		let held = groups.get(key);
		if (held === undefined) {
			held = {
				...one,
				group: {
					date: one.date,
					activityTypeId: one.activityTypeId,
					activityName: one.activityName,
					variantNames: one.room.map((variant) => variant.name),
					roomVariantIds: one.room.map((variant) => variant.id),
					ticks: [],
				},
			};
			groups.set(key, held);
		}
		held.group.ticks.push(one.tick);
	}
	// the tick order is the attendee list's own, sorted here rather than in sql: sqlite's collation
	// is not the pinned locale `unitAlphabet` builds that list with
	for (const { group } of groups.values()) {
		group.ticks.sort((one, other) => one.name.localeCompare(other.name, "en"));
	}
	return [...groups.values()]
		.sort(
			(one, other) =>
				other.date.localeCompare(one.date) ||
				one.activitySortOrder - other.activitySortOrder ||
				compareIds(one.activityTypeId, other.activityTypeId) ||
				byRoomOrder(one.room, other.room),
		)
		.map(({ group }) => group);
}

/**
 * one activity per ticked agent, in one batch: a tick list is one event, so a room's worth of rows
 * is one write rather than one per agent. each row is recorded by the unit, which is what puts it
 * on the agent's day beyond their reach
 */
export async function recordUnitEvent(
	db: Db,
	draft: UnitEventDraft,
	today: string,
): Promise<UnitEventResult> {
	const refusal =
		refuseSeat(draft.actor) ??
		refuseActivityDate(draft.date, today) ??
		(await refuseNonUnitActivity(db, draft.activityTypeId));
	if (refusal) return refusal;
	// through `asColumns` as every other write is: the event's own ticks and the attendee's meet
	// here, and the choice table's key is the pair — a variant sent on both would otherwise fail the
	// whole room's batch rather than being the one choice it is
	const writes: ActivityWrite[] = draft.attendees.map((attendee) => ({
		id: crypto.randomUUID(),
		agentCode: attendee.agentCode,
		date: draft.date,
		recordedBy: "unit",
		// a unit event tags nobody: helping is the agent's own to log, on their own row
		helpedBy: null,
		...asColumns({
			activityTypeId: draft.activityTypeId,
			variantIds: [...(draft.variantIds ?? []), ...(attendee.variantIds ?? [])],
		}),
		supersedesId: null,
		removal: false,
	}));
	await writeActivities(db, writes);
	return { ok: true, activities: writes.map(rowOf) };
}

/**
 * unticks one attendee, by the same supersede the agent's own removal uses. only a seat that
 * manages agents reaches it — the agent whose day it is cannot, which is the whole point of the
 * unit recording it
 */
export async function removeUnitEvent(
	db: Db,
	removal: { actor: SeatRole; agentCode: string; activityId: string },
	today: string,
): Promise<UnitEventRemoveResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	const original = await readActivityFor(
		db,
		removal.agentCode,
		removal.activityId,
	);
	// a row the unit never recorded is not this path's to remove, and saying so would name it
	if (original === undefined || original.recordedBy !== "unit") {
		return { ok: false, reason: "unknown_activity" };
	}
	if (original.supersededBy !== null) {
		return { ok: false, reason: "already_superseded" };
	}
	const refusal = refuseActivityDate(original.date, today);
	if (refusal) return refusal;
	await writeActivities(db, [removalRowFor(original, removal)]);
	return { ok: true };
}

/**
 * takes a whole event off the days it landed on: the rows the screen's group listed, superseded in
 * one batch. the event has no identity in the record, so the ids are the whole of what it names.
 * all or nothing — a half-removed room is worse than a refused one, and since the re-read drops an
 * already-superseded row from its group, the um's second press is the one that goes through
 */
export async function removeUnitEventRows(
	db: Db,
	removal: {
		actor: SeatRole;
		rows: readonly { agentCode: string; activityId: string }[];
	},
	today: string,
): Promise<UnitEventRemoveResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	const found = new Map(
		(
			await readActivitiesByIds(
				db,
				removal.rows.map((row) => row.activityId),
			)
		).map((row) => [row.id, row]),
	);
	const writes: ActivityWrite[] = [];
	for (const row of removal.rows) {
		const original = found.get(row.activityId);
		// the same refusals `removeUnitEvent` makes, asked per row: a row the unit never recorded, or
		// one named against another agent's day, is not this path's to remove — and saying which
		// would name it
		if (
			original === undefined ||
			original.recordedBy !== "unit" ||
			original.agentCode !== row.agentCode
		) {
			return { ok: false, reason: "unknown_activity" };
		}
		if (original.supersededBy !== null) {
			return { ok: false, reason: "already_superseded" };
		}
		const refusal = refuseActivityDate(original.date, today);
		if (refusal) return refusal;
		writes.push(removalRowFor(original, row));
	}
	await writeActivities(db, writes);
	return { ok: true };
}

/**
 * the seat rule, asked of `seat-rules.ts` rather than listed again here: the middleware is the
 * outer layer, and this is the one a test can call
 */
const refuseSeat = (actor: SeatRole): UnitEventRefusal | undefined =>
	mayLogUnitActivity(actor) ? undefined : { ok: false, reason: "agent_seat" };

/** the catalogue decides, as it does on the agent's own path — in the other direction */
async function refuseNonUnitActivity(
	db: Db,
	activityTypeId: string,
): Promise<UnitEventRefusal | undefined> {
	return (await catalogueRecorder(db, activityTypeId)) === "unit"
		? undefined
		: { ok: false, reason: "not_a_unit_activity" };
}
