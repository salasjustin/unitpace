import {
	and,
	count,
	countDistinct,
	eq,
	isNotNull,
	isNull,
	max,
	ne,
	notExists,
	sql,
} from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { Db } from "@/db/client";
import {
	activity,
	activityType,
	activityVariant,
	activityVariantChoice,
	category,
	challengeRow,
	challengeRowVariant,
} from "@/db/schema";
import { type CatalogueActivity, readCatalogue } from "./catalogue.server";
import type { RecordedByInput } from "./catalogue-inputs";
import {
	asDuplicate,
	type ComposeAs,
	type DuplicateName,
	foldAscii,
	refuseSeat,
	type SeatRefusal,
	sameName,
} from "./compose-writes";
import { PRACTICE_MEETING_WITH_A_SENIOR_AGENT } from "./funnels";

/** one activity as the composer lists it: the picker's own row, plus what refuses a delete */
export interface ComposerActivity extends CatalogueActivity {
	/** rows the record holds against it; a delete is refused while this is above zero */
	loggedCount: number;
}

/** one category as the composer lists it, activities and all */
export interface ComposerCategory {
	id: string;
	name: string;
	/** what a delete refusal would carry, on the screen before anything is pressed */
	activityCount: number;
	activities: ComposerActivity[];
}

/**
 * the whole catalogue the um composed, with the two counts the screen shows before she presses
 * anything: how many activities a category holds, and how many events are logged against an
 * activity. the refusals carry the same counts, so a screen working from a stale read still reports
 * a truthful number. the two funnels are not here — they are declarations, not rows (`./funnels.ts`)
 */
export async function readComposerCatalogue(
	db: Db,
): Promise<ComposerCategory[]> {
	const [catalogue, logged] = await Promise.all([
		readCatalogue(db),
		// the null rows are the funnel steps and the approaches, which no catalogue activity holds;
		// excluding them also keeps the tally on `activity_activityTypeId_idx` as a covering scan
		db
			.select({ activityTypeId: activity.activityTypeId, logged: count() })
			.from(activity)
			.where(isNotNull(activity.activityTypeId))
			.groupBy(activity.activityTypeId),
	]);
	const counts = new Map(
		logged.map((row) => [row.activityTypeId, row.logged] as const),
	);
	return catalogue.map((group) => ({
		id: group.id,
		name: group.name,
		activityCount: group.activities.length,
		activities: group.activities.map((offer) => ({
			...offer,
			loggedCount: counts.get(offer.id) ?? 0,
		})),
	}));
}

type UnknownCategory = { ok: false; reason: "unknown_category" };

/**
 * no activity is held under that id — a deleted one, or a funnel step, whose ids are declarations
 * in `./funnels.ts` and never rows. one reason for both: there is nothing to tell apart
 */
type UnknownActivity = { ok: false; reason: "unknown_activity" };

type UnknownVariant = { ok: false; reason: "unknown_variant" };

export interface CreateCategory extends ComposeAs {
	name: string;
}

export type CreateCategoryResult =
	| { ok: true; id: string }
	| SeatRefusal
	| DuplicateName;

/** a new category, last in the unit's own order */
export async function createCategory(
	db: Db,
	draft: CreateCategory,
): Promise<CreateCategoryResult> {
	const refusal =
		refuseSeat(draft.actor) ?? (await refuseHeldCategoryName(db, draft.name));
	if (refusal) return refusal;
	const id = crypto.randomUUID();
	await db
		.insert(category)
		.values({ id, name: draft.name, sortOrder: await nextCategoryOrder(db) });
	return { ok: true, id };
}

export interface RenameCategory extends ComposeAs {
	categoryId: string;
	name: string;
}

export type RenameCategoryResult =
	| { ok: true }
	| SeatRefusal
	| UnknownCategory
	| DuplicateName;

/**
 * the name only: the rows under it are the category's own, and a category's own recapitalisation is
 * a rename to the name it already holds rather than a clash with itself
 */
export async function renameCategory(
	db: Db,
	rename: RenameCategory,
): Promise<RenameCategoryResult> {
	const refusal =
		refuseSeat(rename.actor) ??
		(await refuseUnknownCategory(db, rename.categoryId)) ??
		(await refuseHeldCategoryName(db, rename.name, rename.categoryId));
	if (refusal) return refusal;
	await db
		.update(category)
		.set({ name: rename.name })
		.where(eq(category.id, rename.categoryId));
	return { ok: true };
}

export interface CreateActivity extends ComposeAs {
	categoryId: string;
	name: string;
	recordedBy: RecordedByInput;
}

export type CreateActivityResult =
	| { ok: true; id: string }
	| SeatRefusal
	| UnknownCategory
	| DuplicateName;

/** a new activity, last in its category's order */
export async function createActivity(
	db: Db,
	draft: CreateActivity,
): Promise<CreateActivityResult> {
	const refusal =
		refuseSeat(draft.actor) ??
		(await refuseUnknownCategory(db, draft.categoryId)) ??
		(await refuseHeldActivityName(db, draft.categoryId, draft.name));
	if (refusal) return refusal;
	const id = crypto.randomUUID();
	await db.insert(activityType).values({
		id,
		categoryId: draft.categoryId,
		name: draft.name,
		recordedBy: draft.recordedBy,
		sortOrder: await nextActivityOrder(db, draft.categoryId),
	});
	return { ok: true, id };
}

export interface DeleteCategory extends ComposeAs {
	categoryId: string;
	/** where the activities it holds go; the move and the delete are one write */
	moveTo?: string;
}

/**
 * one activity that cannot follow the move, because the destination already holds its name in some
 * capitalisation. `heldName` is that destination row's own spelling, so the screen can quote both
 */
export interface MoveNameClash {
	id: string;
	name: string;
	heldId: string;
	heldName: string;
}

export type DeleteCategoryResult =
	| { ok: true; movedActivityCount: number }
	| SeatRefusal
	| UnknownCategory
	/** it holds activities and the call offered nowhere to put them */
	| { ok: false; reason: "category_in_use"; activityCount: number }
	| { ok: false; reason: "unknown_move_destination" }
	/** the offered destination is the category being deleted, which is nowhere at all */
	| { ok: false; reason: "move_into_deleted" }
	| { ok: false; reason: "move_name_clash"; clashes: MoveNameClash[] };

/**
 * takes a category off, with the activities it holds reassigned in the same batch — so there is no
 * moment where they point at a row that is gone. nowhere to put them is a refusal carrying the
 * count, because a category in use is never deleted out from under its rows
 */
export async function deleteCategory(
	db: Db,
	removal: DeleteCategory,
): Promise<DeleteCategoryResult> {
	const refusal =
		refuseSeat(removal.actor) ??
		(await refuseUnknownCategory(db, removal.categoryId));
	if (refusal) return refusal;
	const held = await readCategoryActivities(db, removal.categoryId);
	if (held.length === 0) {
		await db.delete(category).where(eq(category.id, removal.categoryId));
		return { ok: true, movedActivityCount: 0 };
	}
	const moveTo = removal.moveTo;
	if (moveTo === undefined) {
		return { ok: false, reason: "category_in_use", activityCount: held.length };
	}
	if (moveTo === removal.categoryId) {
		return { ok: false, reason: "move_into_deleted" };
	}
	if (!(await categoryExists(db, moveTo))) {
		return { ok: false, reason: "unknown_move_destination" };
	}
	const clashes = await moveNameClashes(db, held, moveTo);
	if (clashes.length > 0)
		return { ok: false, reason: "move_name_clash", clashes };
	// the moved activities keep their order among themselves and land after what the destination
	// already holds, so no two rows there share a sort order the read would then break the tie on
	const offset =
		(await nextActivityOrder(db, moveTo)) -
		Math.min(...held.map((row) => row.sortOrder));
	await db.batch([
		db
			.update(activityType)
			.set({
				categoryId: moveTo,
				sortOrder: sql`${activityType.sortOrder} + ${offset}`,
			})
			.where(eq(activityType.categoryId, removal.categoryId)),
		db.delete(category).where(eq(category.id, removal.categoryId)),
	]);
	return { ok: true, movedActivityCount: held.length };
}

export interface RenameActivity extends ComposeAs {
	activityTypeId: string;
	name: string;
}

export type RenameActivityResult =
	| { ok: true }
	| SeatRefusal
	| UnknownActivity
	| DuplicateName;

/**
 * the name only. who logs the activity is set when it is composed and not edited here: rows are
 * already logged under it, and moving them between the agent's own day and the unit's tick list is
 * a different ask than renaming (ticket t11 asks to add and rename)
 */
export async function renameActivity(
	db: Db,
	rename: RenameActivity,
): Promise<RenameActivityResult> {
	const seat = refuseSeat(rename.actor);
	if (seat) return seat;
	const found = await readActivity(db, rename.activityTypeId);
	if (found === undefined) return { ok: false, reason: "unknown_activity" };
	const refusal = await refuseHeldActivityName(
		db,
		found.categoryId,
		rename.name,
		found.id,
	);
	if (refusal) return refusal;
	await db
		.update(activityType)
		.set({ name: rename.name })
		.where(eq(activityType.id, found.id));
	return { ok: true };
}

export interface DeleteActivity extends ComposeAs {
	activityTypeId: string;
}

export type DeleteActivityResult =
	| { ok: true }
	| SeatRefusal
	| UnknownActivity
	/** events are logged against it, and they are the record — there is nowhere to move them to */
	| { ok: false; reason: "activity_in_use"; loggedCount: number }
	/** a challenge row pays for it or one of its variants; the um edits those challenges first */
	| { ok: false; reason: "activity_in_challenge"; challengeCount: number };

/**
 * takes an activity off with its variants in the same batch — a variant belongs to one activity and
 * is shared with nothing, so leaving them would orphan rows nothing could ever reach again
 */
export async function deleteActivity(
	db: Db,
	removal: DeleteActivity,
): Promise<DeleteActivityResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	const found = await readActivity(db, removal.activityTypeId);
	if (found === undefined) return { ok: false, reason: "unknown_activity" };
	const loggedCount = await countLoggedEvents(db, found.id);
	if (loggedCount > 0) {
		return { ok: false, reason: "activity_in_use", loggedCount };
	}
	const challengeCount = await countPayingChallenges(db, found.id);
	if (challengeCount > 0) {
		return { ok: false, reason: "activity_in_challenge", challengeCount };
	}
	await db.batch([
		db
			.delete(activityVariant)
			.where(eq(activityVariant.activityTypeId, found.id)),
		db.delete(activityType).where(eq(activityType.id, found.id)),
	]);
	return { ok: true };
}

export interface AddVariant extends ComposeAs {
	activityTypeId: string;
	/** the question it answers, left out where the activity asks only one */
	axis?: string;
	name: string;
}

export type AddVariantResult =
	| { ok: true; id: string }
	| SeatRefusal
	| UnknownActivity
	| DuplicateName;

/** a new variant on an activity, last in that activity's order */
export async function addVariant(
	db: Db,
	draft: AddVariant,
): Promise<AddVariantResult> {
	const seat = refuseSeat(draft.actor);
	if (seat) return seat;
	const found = await readActivity(db, draft.activityTypeId);
	if (found === undefined) return { ok: false, reason: "unknown_activity" };
	// the question as the activity already spells it, so *Where* joins *where* rather than opening a
	// second question that reads the same — the one-name-per-case rule the categories follow
	const axis = await heldAxis(db, found.id, draft.axis);
	const refusal = await refuseHeldVariantName(db, found.id, axis, draft.name);
	if (refusal) return refusal;
	const id = crypto.randomUUID();
	await db.insert(activityVariant).values({
		id,
		activityTypeId: found.id,
		axis,
		name: draft.name,
		sortOrder: await nextVariantOrder(db, found.id),
	});
	return { ok: true, id };
}

export interface RenameVariant extends ComposeAs {
	variantId: string;
	name: string;
}

export type RenameVariantResult =
	| { ok: true }
	| SeatRefusal
	| UnknownVariant
	| DuplicateName;

/** the name only: the variant keeps its activity and the question it answers */
export async function renameVariant(
	db: Db,
	rename: RenameVariant,
): Promise<RenameVariantResult> {
	const seat = refuseSeat(rename.actor);
	if (seat) return seat;
	const found = await readVariant(db, rename.variantId);
	if (found === undefined) return { ok: false, reason: "unknown_variant" };
	const refusal = await refuseHeldVariantName(
		db,
		found.activityTypeId,
		found.axis,
		rename.name,
		found.id,
	);
	if (refusal) return refusal;
	await db
		.update(activityVariant)
		.set({ name: rename.name })
		.where(eq(activityVariant.id, found.id));
	return { ok: true };
}

export interface DeleteVariant extends ComposeAs {
	variantId: string;
}

export type DeleteVariantResult =
	| { ok: true }
	| SeatRefusal
	| UnknownVariant
	/** the code names it by id, as helper credit on a practice meeting does; a re-add mints another id */
	| { ok: false; reason: "built_in" }
	/** logged events carry it, and they are the record; retiring it is not offered */
	| { ok: false; reason: "variant_in_use"; loggedCount: number }
	/** a challenge row narrows to it; the um edits those challenges first */
	| { ok: false; reason: "variant_in_challenge"; challengeCount: number };

/** the variants the code names by id rather than reading off the catalogue */
const BUILT_IN_VARIANT_IDS: readonly string[] = [
	PRACTICE_MEETING_WITH_A_SENIOR_AGENT,
];

/** the refusals are `deleteActivity`'s own, scoped down to the one variant */
export async function deleteVariant(
	db: Db,
	removal: DeleteVariant,
): Promise<DeleteVariantResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	if (BUILT_IN_VARIANT_IDS.includes(removal.variantId)) {
		return { ok: false, reason: "built_in" };
	}
	// the delete carries its own refusals, so a log landing after any read here stops it rather
	// than tripping the foreign key; the counts are read only to word a refusal
	const deleted = await db
		.delete(activityVariant)
		.where(
			and(
				eq(activityVariant.id, removal.variantId),
				notExists(
					db
						.select({ held: sql`1` })
						.from(activityVariantChoice)
						.where(eq(activityVariantChoice.variantId, activityVariant.id)),
				),
				notExists(
					db
						.select({ held: sql`1` })
						.from(challengeRowVariant)
						.where(eq(challengeRowVariant.variantId, activityVariant.id)),
				),
			),
		)
		.returning({ id: activityVariant.id });
	if (deleted.length > 0) return { ok: true };
	const found = await readVariant(db, removal.variantId);
	if (found === undefined) return { ok: false, reason: "unknown_variant" };
	const loggedCount = await countEventsCarrying(db, found.id);
	if (loggedCount > 0) {
		return { ok: false, reason: "variant_in_use", loggedCount };
	}
	const challengeCount = await countNarrowingChallenges(db, found.id);
	return { ok: false, reason: "variant_in_challenge", challengeCount };
}

/** `and` drops an undefined term, so a rename excludes its own row and a create excludes nothing */
const otherThan = (column: SQLiteColumn, exceptId: string | undefined) =>
	exceptId === undefined ? undefined : ne(column, exceptId);

const refuseHeldCategoryName = async (
	db: Db,
	name: string,
	exceptId?: string,
) =>
	asDuplicate(
		await db
			.select({ id: category.id, name: category.name })
			.from(category)
			.where(
				and(sameName(category.name, name), otherThan(category.id, exceptId)),
			)
			.limit(1),
	);

const refuseHeldActivityName = async (
	db: Db,
	categoryId: string,
	name: string,
	exceptId?: string,
) =>
	asDuplicate(
		await db
			.select({ id: activityType.id, name: activityType.name })
			.from(activityType)
			.where(
				and(
					eq(activityType.categoryId, categoryId),
					sameName(activityType.name, name),
					otherThan(activityType.id, exceptId),
				),
			)
			.limit(1),
	);

/**
 * the variant names one activity holds under one question. the database cannot hold this key — it
 * would run through the nullable `axis` and sqlite counts two nulls as distinct — so the rule is
 * this path's, and the window between the read and the insert is the cost of that (t2's third gap)
 */
const refuseHeldVariantName = async (
	db: Db,
	activityTypeId: string,
	axis: string | null,
	name: string,
	exceptId?: string,
) =>
	asDuplicate(
		await db
			.select({ id: activityVariant.id, name: activityVariant.name })
			.from(activityVariant)
			.where(
				and(
					eq(activityVariant.activityTypeId, activityTypeId),
					sameAxis(axis),
					sameName(activityVariant.name, name),
					otherThan(activityVariant.id, exceptId),
				),
			)
			.limit(1),
	);

/** the activity's single question is a question of its own, and the null is how the column says so */
const sameAxis = (axis: string | null) =>
	axis === null
		? isNull(activityVariant.axis)
		: sameName(activityVariant.axis, axis);

/** the spelling the activity already asks that question under, or the one just typed */
async function heldAxis(
	db: Db,
	activityTypeId: string,
	axis: string | undefined,
): Promise<string | null> {
	if (axis === undefined) return null;
	const held = await db
		.select({ axis: activityVariant.axis })
		.from(activityVariant)
		.where(
			and(
				eq(activityVariant.activityTypeId, activityTypeId),
				sameName(activityVariant.axis, axis),
			),
		)
		.limit(1);
	return held[0]?.axis ?? axis;
}

/**
 * how many rows the record holds against one activity — a removal and a superseded correction among
 * them, because the foreign key refuses to leave any of them dangling and a removed event is still
 * a row. reads `activity_activityTypeId_idx` alone (ticket t11's own index)
 */
async function countLoggedEvents(db: Db, activityTypeId: string) {
	const rows = await db
		.select({ logged: count() })
		.from(activity)
		.where(eq(activity.activityTypeId, activityTypeId));
	return rows[0]?.logged ?? 0;
}

/**
 * how many challenges hold a row on the activity. a row narrowed to one of its variants carries the
 * activity too — the check puts one under every variant and the challenge write path holds the
 * variant to that activity — so this one column covers the variants the batch takes with it
 */
async function countPayingChallenges(db: Db, activityTypeId: string) {
	const rows = await db
		.select({ paying: countDistinct(challengeRow.challengeId) })
		.from(challengeRow)
		.where(eq(challengeRow.activityTypeId, activityTypeId));
	return rows[0]?.paying ?? 0;
}

/** how many logged rows carry the variant — a removal copies none, so it is never among them */
async function countEventsCarrying(db: Db, variantId: string) {
	const rows = await db
		.select({ logged: count() })
		.from(activityVariantChoice)
		.where(eq(activityVariantChoice.variantId, variantId));
	return rows[0]?.logged ?? 0;
}

/** how many challenges hold a row narrowed to the variant, two rows in one challenge counting once */
async function countNarrowingChallenges(db: Db, variantId: string) {
	const rows = await db
		.select({ paying: countDistinct(challengeRow.challengeId) })
		.from(challengeRowVariant)
		.innerJoin(challengeRow, eq(challengeRow.id, challengeRowVariant.rowId))
		.where(eq(challengeRowVariant.variantId, variantId));
	return rows[0]?.paying ?? 0;
}

const readCategoryActivities = (db: Db, categoryId: string) =>
	db
		.select({
			id: activityType.id,
			name: activityType.name,
			sortOrder: activityType.sortOrder,
		})
		.from(activityType)
		.where(eq(activityType.categoryId, categoryId));

/**
 * every moving activity the destination already holds the name of. the unique key would refuse the
 * move as a whole, which would surface as a constraint violation naming neither row — so the read
 * comes first here too, and the screen can offer a rename before the move
 */
async function moveNameClashes(
	db: Db,
	moving: readonly { id: string; name: string }[],
	moveTo: string,
): Promise<MoveNameClash[]> {
	const held = new Map(
		(await readCategoryActivities(db, moveTo)).map((row) => [
			foldAscii(row.name),
			row,
		]),
	);
	return moving.flatMap((row) => {
		const clash = held.get(foldAscii(row.name));
		return clash
			? [{ id: row.id, name: row.name, heldId: clash.id, heldName: clash.name }]
			: [];
	});
}

/** the activity as its own row, which is also what says a funnel step's id names none */
const readActivity = async (db: Db, activityTypeId: string) =>
	(
		await db
			.select({ id: activityType.id, categoryId: activityType.categoryId })
			.from(activityType)
			.where(eq(activityType.id, activityTypeId))
			.limit(1)
	)[0];

const readVariant = async (db: Db, variantId: string) =>
	(
		await db
			.select({
				id: activityVariant.id,
				activityTypeId: activityVariant.activityTypeId,
				axis: activityVariant.axis,
			})
			.from(activityVariant)
			.where(eq(activityVariant.id, variantId))
			.limit(1)
	)[0];

const categoryExists = async (db: Db, categoryId: string) =>
	(
		await db
			.select({ id: category.id })
			.from(category)
			.where(eq(category.id, categoryId))
			.limit(1)
	).length > 0;

const refuseUnknownCategory = async (
	db: Db,
	categoryId: string,
): Promise<UnknownCategory | undefined> =>
	(await categoryExists(db, categoryId))
		? undefined
		: { ok: false, reason: "unknown_category" };

/**
 * where a new row sits in the order it is composed into: after everything already there. a scope
 * holding nothing starts at zero, which is where the seeded rows start
 */
const nextOrder = async (rows: Promise<{ highest: number | null }[]>) =>
	((await rows)[0]?.highest ?? -1) + 1;

const nextCategoryOrder = (db: Db) =>
	nextOrder(db.select({ highest: max(category.sortOrder) }).from(category));

const nextActivityOrder = (db: Db, categoryId: string) =>
	nextOrder(
		db
			.select({ highest: max(activityType.sortOrder) })
			.from(activityType)
			.where(eq(activityType.categoryId, categoryId)),
	);

const nextVariantOrder = (db: Db, activityTypeId: string) =>
	nextOrder(
		db
			.select({ highest: max(activityVariant.sortOrder) })
			.from(activityVariant)
			.where(eq(activityVariant.activityTypeId, activityTypeId)),
	);
