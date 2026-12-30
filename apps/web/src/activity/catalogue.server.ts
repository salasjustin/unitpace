import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
	activityType,
	activityVariant,
	category,
	occupation,
	type RecordedBy,
} from "@/db/schema";

/**
 * a price is the default a new challenge row opens at. null is unpriced — nobody has said — and
 * never coalesces to 0, which would say the unit decided it is worth nothing
 */
type DefaultPoints = number | null;

export interface CatalogueVariant {
	id: string;
	name: string;
	/** wins over the activity's own price where a row narrows to this variant */
	defaultPoints: DefaultPoints;
}

/** the variants answering one question: *Post* asks *where* and *what for*, most activities ask once */
export interface CatalogueAxis {
	/** the question's name, or null where the activity asks only one */
	axis: string | null;
	variants: CatalogueVariant[];
}

export interface CatalogueActivity {
	id: string;
	name: string;
	recordedBy: RecordedBy;
	/** what a row on the activity alone opens at; *Client servicing* has no variant to carry one */
	defaultPoints: DefaultPoints;
	axes: CatalogueAxis[];
}

export interface CatalogueCategory {
	id: string;
	name: string;
	activities: CatalogueActivity[];
}

/**
 * the unit's whole catalogue, in the order it composed it: the categories the um owns, the
 * activities inside each, and each activity's variants grouped by the question they answer. the two
 * funnels are not here — they are built in (`./funnels.ts`), so nothing composed can reach a step
 */
export async function readCatalogue(db: Db): Promise<CatalogueCategory[]> {
	const rows = await db
		.select({
			categoryId: category.id,
			categoryName: category.name,
			activityId: activityType.id,
			activityName: activityType.name,
			recordedBy: activityType.recordedBy,
			activityPoints: activityType.defaultPoints,
			axis: activityVariant.axis,
			variantId: activityVariant.id,
			variantName: activityVariant.name,
			variantPoints: activityVariant.defaultPoints,
		})
		.from(category)
		// left-joined both ways down: a category with no activities, and an activity with no variants
		// (Client servicing has none), are still theirs to see
		.leftJoin(activityType, eq(activityType.categoryId, category.id))
		.leftJoin(
			activityVariant,
			eq(activityVariant.activityTypeId, activityType.id),
		)
		// the id settles every tie: nothing keeps two rows in one scope off the same sort order, and
		// a list that reorders itself between two reads of the same rows is worse than either order
		.orderBy(
			asc(category.sortOrder),
			asc(category.id),
			asc(activityType.sortOrder),
			asc(activityType.id),
			asc(activityVariant.sortOrder),
			asc(activityVariant.id),
		);

	const categories: CatalogueCategory[] = [];
	for (const row of rows) {
		let found = categories.at(-1);
		if (found?.id !== row.categoryId) {
			found = { id: row.categoryId, name: row.categoryName, activities: [] };
			categories.push(found);
		}
		if (row.activityId === null || row.activityName === null) continue;
		let activity = found.activities.at(-1);
		if (activity?.id !== row.activityId) {
			activity = {
				id: row.activityId,
				name: row.activityName,
				// the join's nullability, not the column's: the row is here, so is its recorder
				recordedBy: row.recordedBy ?? "agent",
				defaultPoints: row.activityPoints,
				axes: [],
			};
			found.activities.push(activity);
		}
		if (row.variantId === null || row.variantName === null) continue;
		// by the question it answers rather than by the row before it: a variant the um adds later
		// sorts after the activity's other questions and still belongs to its own
		let axis = activity.axes.find((one) => one.axis === row.axis);
		if (axis === undefined) {
			axis = { axis: row.axis, variants: [] };
			activity.axes.push(axis);
		}
		axis.variants.push({
			id: row.variantId,
			name: row.variantName,
			defaultPoints: row.variantPoints,
		});
	}
	return categories;
}

/**
 * the catalogue narrowed to what one recorder logs, with a category left holding none of them
 * dropped rather than standing as a heading with nothing under it. the agent's picker and the um's
 * tick list are the same narrowing in opposite directions, so the rule has one owner
 */
export const narrowCatalogue = (
	catalogue: CatalogueCategory[],
	recordedBy: RecordedBy,
): CatalogueCategory[] =>
	catalogue.flatMap((group) => {
		const activities = group.activities.filter(
			(offer) => offer.recordedBy === recordedBy,
		);
		return activities.length === 0 ? [] : [{ ...group, activities }];
	});

/** the unit's occupation list, in its own order: the composer's picker and a client's details */
export const readOccupations = (db: Db) =>
	db
		.select({ id: occupation.id, name: occupation.name })
		.from(occupation)
		.orderBy(asc(occupation.sortOrder));

/** one job from that list, derived from the read so the two cannot drift */
export type Occupation = Awaited<ReturnType<typeof readOccupations>>[number];
