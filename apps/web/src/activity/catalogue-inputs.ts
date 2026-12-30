import * as z from "zod";
import { catalogueId } from "./activity-inputs";

const NAME = "Enter a name";

/**
 * a name the um typed for a category, an activity or a variant. trimmed and never blank; the
 * capitals are kept as typed, because the case-insensitive unique keys are the index's collation
 * and not the column's — *Advertisement* and *advertisement* are one name held however she wrote it
 */
const catalogueName = z.string(NAME).trim().min(1, NAME);

const AXIS = "Name the question, or leave it out";

/**
 * the question a variant answers — *where*, *what for* — left out where the activity asks only one.
 * absent rather than blank: the column's null *is* the single question, so a sent empty string
 * would be a second question reading as no question at all
 */
const axisName = z.string(AXIS).trim().min(1, AXIS).optional();

export const createCategoryInput = z.object({ name: catalogueName });

export const renameCategoryInput = z.object({
	categoryId: catalogueId,
	name: catalogueName,
});

/**
 * *Delete*: `moveTo` is where the category's activities go, and the move and the delete are one
 * write. left out is the refusal path — a category holding activities and nowhere to put them
 */
export const deleteCategoryInput = z.object({
	categoryId: catalogueId,
	moveTo: catalogueId.optional(),
});

/**
 * who logs the activity: the agent on their own day, or the unit through the um's tick list. the
 * other three `RecordedBy` sources are not the um's to compose — a client move, a person's own
 * registration and the import are each written by a path of their own
 */
export const recordedByInput = z.enum(["agent", "unit"], "Say who logs it");

export const createActivityInput = z.object({
	categoryId: catalogueId,
	name: catalogueName,
	recordedBy: recordedByInput,
});

export const renameActivityInput = z.object({
	activityTypeId: catalogueId,
	name: catalogueName,
});

export const deleteActivityInput = z.object({ activityTypeId: catalogueId });

export const addVariantInput = z.object({
	activityTypeId: catalogueId,
	axis: axisName,
	name: catalogueName,
});

/** the name only: a variant keeps the question it answers */
export const renameVariantInput = z.object({
	variantId: catalogueId,
	name: catalogueName,
});

export const deleteVariantInput = z.object({ variantId: catalogueId });

export type RecordedByInput = z.infer<typeof recordedByInput>;
