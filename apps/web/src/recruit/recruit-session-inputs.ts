import * as z from "zod";
import { catalogueId } from "@/activity/activity-inputs";
import { recruitId } from "./recruit-record-inputs";

/** a session's id: the uuid scheduling made, or a seed's own; the lookup decides the rest */
const sessionId = z.string().min(1).max(80);

const PLACE = "Enter a place, 80 characters at most";

/** a venue's name in words; blank is none */
const place = z
	.string(PLACE)
	.trim()
	.max(80, PLACE)
	.transform((typed) => typed || null);

const STARTS_AT = "Pick a start time";

/** manila hh:mm on a 24-hour clock, as a time input sends it; blank is none */
const startsAt = z
	.union([z.literal(""), z.iso.time({ precision: -1, error: STARTS_AT })])
	.transform((typed) => typed || null);

const MEETING_LINK =
	"Enter a link starting http:// or https://, 500 characters at most";

/** http or https only: the recruit's page renders it as a link, so no other scheme gets through */
const meetingLink = z
	.string(MEETING_LINK)
	.trim()
	.max(500, MEETING_LINK)
	.pipe(z.union([z.literal(""), z.httpUrl(MEETING_LINK)]))
	.transform((typed) => typed || null);

const BATCH = "Pick up to 40 recruits";

/**
 * d1 binds at most 100 parameters a statement and a batch's insert takes two a recruit, so 40
 * leaves room for the rest of the statement
 */
const batch = z.array(recruitId).max(40, BATCH);

const heldOn = z.iso.date("Pick a date");

export const scheduleRecruitSessionInput = z.object({
	/** minted once per dialog, so a press sent twice lands one session */
	sessionId: z.uuid().optional(),
	itemId: catalogueId,
	/** any day: ahead, or one already held */
	heldOn,
	/** a career preview's is required, which the write enforces since the item decides it */
	startsAt: startsAt.nullish().transform((typed) => typed ?? null),
	place: place.nullish().transform((typed) => typed ?? null),
	meetingLink: meetingLink.nullish().transform((typed) => typed ?? null),
	recruitIds: batch.min(1, "Pick at least one recruit"),
	move: z.boolean().optional(),
});

export const editRecruitSessionInput = z.object({
	sessionId,
	heldOn: heldOn.optional(),
	/** each left out stays as it was; null or blank clears it */
	startsAt: startsAt.nullable().optional(),
	place: place.nullable().optional(),
	meetingLink: meetingLink.nullable().optional(),
	recruitIds: batch.min(1, "Pick at least one recruit").optional(),
	move: z.boolean().optional(),
});

export const cancelRecruitSessionInput = z.object({ sessionId });

export const markSessionAttendanceInput = z.object({
	sessionId,
	attended: batch,
});
