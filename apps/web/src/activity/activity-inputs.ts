import * as z from "zod";
import type { FunnelStep } from "@/db/schema";
import { APPROACH_KINDS, APPROACH_PURPOSES } from "./funnels";

// an object rather than a tuple: the satisfies fails if the funnel's steps grow past this list
const funnelSteps = {
	approached: "approached",
	presented: "presented",
	closed: "closed",
	submitted: "submitted",
} as const satisfies Record<FunnelStep, FunnelStep>;

/** a catalogue id: the slug a migration wrote or the uuid a um's screen made, never prose */
export const catalogueId = z.string().regex(/^[a-z0-9-]{1,80}$/);

/**
 * an agent code as a picker hands it back: one of the unit's own, never typed prose. a code
 * carrying a space or a comma is somebody's name, which is what the pattern is here to refuse
 */
export const agentCodeInput = z
	.string()
	.trim()
	.regex(/^[A-Za-z0-9-]{1,16}$/);

/**
 * how many variants one activity may carry — one per axis it asks about, and *Post* asks the most
 * at two. the hard ceiling is d1's 100 bound parameters, which a two-column insert hits at 50 rows
 */
const MAX_VARIANTS = 8;

/**
 * what happened: a funnel step, or one of the unit's activities with the variants chosen. no
 * `recordedBy` — the source is the server's to say, or an agent could log the unit's own activities
 * as the unit and never be ticked by anyone
 */
export const activityWhatInput = z.union([
	z.object({
		funnelStep: z.enum(funnelSteps),
		/** an approach's own tag; absent is the plain approach, and the server refuses it elsewhere */
		purpose: z.enum(APPROACH_PURPOSES).optional(),
	}),
	z.object({
		activityTypeId: catalogueId,
		variantIds: z.array(catalogueId).max(MAX_VARIANTS).default([]),
	}),
]);

/**
 * one activity for the seat's own day. no agent code: the activity is the seat's, so a sent one is
 * stripped, as on the counter writes
 */
export const recordActivityInput = z.object({
	date: z.iso.date(),
	what: activityWhatInput,
	/** who helped, on a presentation or a practice meeting; the server refuses it anywhere else */
	helpedBy: agentCodeInput.optional(),
});

/**
 * one of the agent's own activities, as the *Log activity* sheet submits it: the activity picked and
 * a variant per axis it asks about. there is no funnel branch here and no `recordedBy` — a step is
 * not the sheet's to log, and the shape rather than a check is what makes one unreachable. `date` is
 * any day the open month holds, which the write checks against the clock
 */
export const logActivityInput = z.object({
	date: z.iso.date(),
	activityTypeId: catalogueId,
	variantIds: z.array(catalogueId).max(MAX_VARIANTS).default([]),
	/**
	 * who helped, on a practice meeting; the write checks the code against the unit's own seats and
	 * refuses a tag on any other activity
	 */
	helpedBy: agentCodeInput.optional(),
});

/**
 * how far one call may move one kind of approach — a burst of hold-to-repeat, not an import. each
 * tap is a row of its own, so the bound is what a day of tapping can honestly reach
 */
const MAX_TAPS_PER_BURST = 200;

/**
 * how many approaches one agent may carry on one day, every kind counted together — the ceiling the
 * counters kept on a column, re-expressed on rows. each approach is a row, so a hold-to-repeat that
 * ran away would otherwise spend the whole unit's share of d1's daily writes
 */
export const MAX_APPROACHES_PER_DAY = 999;

/**
 * a burst of taps on home's approaches counter, as the ledger flushes it: a count per button
 * pressed, negative where the *Undo* took some back. `deltas` is partial on purpose — `z.record`
 * over an enum demands every key
 */
export const approachAdjustInput = z.object({
	// the manila day the phone believes it is counting against; the write checks it against the clock
	date: z.iso.date(),
	deltas: z.partialRecord(
		z.enum(APPROACH_KINDS),
		z.int().min(-MAX_TAPS_PER_BURST).max(MAX_TAPS_PER_BURST),
	),
});

/** the correction replaces the whole of what was logged, on whatever day it now belongs to */
export const correctActivityInput = z.object({
	activityId: z.uuid(),
	date: z.iso.date(),
	what: activityWhatInput,
	/** left out to take the tag off, which takes the helper's credit with it */
	helpedBy: agentCodeInput.optional(),
});

export const removeActivityInput = z.object({ activityId: z.uuid() });

/**
 * the page of days History asks for: the days before `before`, at most `limit` of them. the
 * ceiling is what a caller cannot ask past — a page is days of one agent's events, and a request
 * for a year of them is nobody's screen
 */
export const activityHistoryInput = z.object({
	/** the page starts before this day; omitted is the first page, which starts at today */
	before: z.iso.date().optional(),
	limit: z.int().min(1).max(60).default(30),
});

/** the window one agent's activities are read over; both ends are manila days and both count */
export const activityWindowInput = z.object({
	start: z.iso.date(),
	end: z.iso.date(),
});

/** how many agents one tick list may carry: the unit's own room, never an import */
const MAX_ATTENDEES = 60;

/**
 * the um's tick list — one event, and who was there. no actor: which seat is logging it is the
 * server's to say, exactly as `recordedBy` is. and no inviter and no guest on it, on any variant,
 * career orientation included (plan/activity-record/decisions.md §the invite nobody can type
 * honestly) — the field is absent rather than ignored, so nothing downstream can look for one
 */
export const unitEventInput = z.object({
	date: z.iso.date(),
	activityTypeId: catalogueId,
	/** the event's own, which every attendee's row carries */
	variantIds: z.array(catalogueId).max(MAX_VARIANTS).default([]),
	attendees: z
		.array(
			z.object({
				agentCode: agentCodeInput,
				/** the attendee's own ticks, *shared my learnings* among them */
				variantIds: z.array(catalogueId).max(MAX_VARIANTS).default([]),
			}),
		)
		.min(1)
		.max(MAX_ATTENDEES),
});

/** unticking one attendee: the row on their day, which only the um reaches */
export const unitEventRemoveInput = z.object({
	agentCode: agentCodeInput,
	activityId: z.uuid(),
});

/**
 * removing a whole event: the rows its group listed, each named the same way as a single untick.
 * the event has no identity in the record, so the ids the screen can see are the whole of what it
 * takes off — and the write is all-or-nothing, since a half-removed room is worse than a refused one
 */
export const unitEventRowsRemoveInput = z.object({
	rows: z.array(unitEventRemoveInput).min(1).max(MAX_ATTENDEES),
});
