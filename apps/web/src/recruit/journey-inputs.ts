import * as z from "zod";
import { catalogueId } from "@/activity/activity-inputs";
import { RECRUITMENT_STEPS } from "@/activity/funnels";
import type { JourneyItemKind } from "@/db/schema";

/** one of the funnel's eight: nothing names a group outside them, which is why none is ever added */
const journeyGroup = z.enum(
	RECRUITMENT_STEPS.map((step) => step.id),
	"Pick one of the eight groups",
);

const NAME = "Enter a name, 80 characters at most";

/** trimmed, never blank; the capitals kept as typed, since uniqueness within a group folds case */
const journeyItemName = z.string(NAME).trim().min(1, NAME).max(80, NAME);

const NOTE = "Keep the note to 120 characters";

/** the grey line under a requirement's name. a cleared note is no note, never a blank one */
const journeyItemNote = z
	.string(NOTE)
	.trim()
	.max(120, NOTE)
	.nullable()
	.transform((note) => note || null);

/**
 * what the admin may add. the four payments and the two coding items are the board's furniture:
 * a payment carries a receipt the recruit's page records, and coding is read from the import
 */
export const ADDABLE_KINDS = [
	"tick",
	"dated",
] as const satisfies readonly JourneyItemKind[];

export type AddableKind = (typeof ADDABLE_KINDS)[number];

export const addJourneyItemInput = z.object({
	group: journeyGroup,
	name: journeyItemName,
	kind: z.enum(ADDABLE_KINDS, "Pick a tick or a dated tick"),
	note: journeyItemNote.default(null),
});

/** a journey item's id: the slug the seed wrote or the uuid an add made */
const journeyItemId = catalogueId;

/** note required, never defaulted: a caller leaving it out would otherwise clear the one held */
export const renameJourneyItemInput = z.object({
	itemId: journeyItemId,
	name: journeyItemName,
	note: journeyItemNote,
});

export const moveJourneyItemInput = z.object({
	itemId: journeyItemId,
	toGroup: journeyGroup,
});

/** every item the group holds, in the new order; the cap only bounds what a caller can send */
export const reorderJourneyItemsInput = z.object({
	group: journeyGroup,
	orderedIds: z.array(journeyItemId).max(100),
});
