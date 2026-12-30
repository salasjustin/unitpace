import type { CountingSeat } from "@/auth/seat";
import type { Db } from "@/db/client";
import { type HelperChoice, helperChoices } from "@/team/helper-choices";
import { readUnitTeam } from "@/team/team.server";
import {
	type ActivityWhat,
	type CorrectResult,
	correctActivity,
	type RecordResult,
	type RemoveResult,
	recordActivity,
	removeActivity,
} from "./activity.server";
import {
	type CatalogueCategory,
	narrowCatalogue,
	readCatalogue,
} from "./catalogue.server";

/**
 * what *Log activity* offers, and the whole of it: the unit's catalogue narrowed to the activities
 * the catalogue says the agent records themselves, still in the categories the um composed. the
 * unit's own (*Attend*, *Unit GC*) are left out — the tick list is the only way one lands on a day.
 * the funnel steps were never catalogue rows at all (plan/activity-record/brief.md §The agent's day)
 */
export const readLoggableActivities = async (
	db: Db,
): Promise<CatalogueCategory[]> =>
	narrowCatalogue(await readCatalogue(db), "agent");

/**
 * who *Log activity* offers as the helper on a practice meeting: the unit's seats in force today,
 * the asking agent left out. the write checks a tag against this same list rather than against a
 * second rule, so a code the sheet cannot offer is one the endpoint behind it refuses — another
 * unit's, or one whose service has ended
 */
export const readHelperChoices = async (
	db: Db,
	agentCode: string,
	today: string,
): Promise<HelperChoice[]> =>
	helperChoices(await readUnitTeam(db, today), agentCode);

/** one of the agent's own activities, as the *Log activity* sheet submits it */
export interface OwnActivityDraft {
	agentCode: string;
	/** any manila day inside the open month, the agent's to log as it is theirs to correct */
	date: string;
	activityTypeId: string;
	/** one per axis the activity asks about, so *Post* carries two */
	variantIds?: string[];
	/** who helped, from the unit's own seats; only a practice meeting carries one off this path */
	helpedBy?: string;
}

/**
 * what the picker never offered: an activity off the list `readLoggableActivities` returns — the
 * unit's own, or one no catalogue row names at all. `unknown_variant` is a variant off that
 * activity's own axes — another activity's, or none of the unit's
 */
export type OwnActivityRefusal =
	| { ok: false; reason: "not_an_agent_activity" }
	| { ok: false; reason: "unknown_variant" }
	/** a helper code the picker never offered: another unit's, or one no longer in this one */
	| { ok: false; reason: "unknown_helper" };

export type OwnActivityResult = RecordResult | OwnActivityRefusal;

/**
 * what the picker never offered, whether the row is being logged for the first time or corrected.
 * read from the picker itself rather than checked against a second rule, so nothing the sheet
 * cannot offer can be written through the endpoint behind it. a funnel step names no activity and
 * is asked nothing here — a step is not the sheet's to log, and the write refuses one off this path
 */
async function refuseOffPicker(
	db: Db,
	agentCode: string,
	what: { activityTypeId?: string; variantIds?: string[] },
	helpedBy: string | undefined,
	today: string,
): Promise<OwnActivityRefusal | undefined> {
	if (what.activityTypeId !== undefined) {
		const offered = await readLoggableActivities(db);
		const activity = offered
			.flatMap((group) => group.activities)
			.find((offer) => offer.id === what.activityTypeId);
		if (activity === undefined) {
			return { ok: false, reason: "not_an_agent_activity" };
		}
		const offers = new Set(
			activity.axes.flatMap((axis) =>
				axis.variants.map((variant) => variant.id),
			),
		);
		if (what.variantIds?.some((variantId) => !offers.has(variantId))) {
			return { ok: false, reason: "unknown_variant" };
		}
	}
	// the same list the picker is built from, so the sheet is not what keeps another unit's code out
	if (helpedBy !== undefined) {
		const helpers = await readHelperChoices(db, agentCode, today);
		if (!helpers.some((helper) => helper.agentCode === helpedBy)) {
			return { ok: false, reason: "unknown_helper" };
		}
	}
	return undefined;
}

/** logs one activity on the agent's own day, held to the picker the sheet is built from */
export async function recordOwnActivity(
	db: Db,
	draft: OwnActivityDraft,
	today: string,
): Promise<OwnActivityResult> {
	const refusal = await refuseOffPicker(
		db,
		draft.agentCode,
		draft,
		draft.helpedBy,
		today,
	);
	return (
		refusal ??
		recordActivity(
			db,
			{
				agentCode: draft.agentCode,
				date: draft.date,
				what: {
					activityTypeId: draft.activityTypeId,
					variantIds: draft.variantIds,
				},
				recordedBy: "agent",
				helpedBy: draft.helpedBy,
			},
			today,
		)
	);
}

/** one of the agent's own activities as History corrects it: the whole of what it now says */
export interface OwnCorrection {
	agentCode: string;
	activityId: string;
	/** any manila day inside the open month, theirs to correct as it is theirs to log */
	date: string;
	what: ActivityWhat;
	/** who helped; left out takes the tag off, and the helper's credit with it */
	helpedBy?: string;
}

export type OwnCorrectResult = CorrectResult | OwnActivityRefusal;

/**
 * corrects one of the agent's own activities, held to the picker exactly as a first log is. the
 * row's own rules are the write's behind it — the day, the shape, and the unit's own activities,
 * which is what stops a Follow-up being corrected into attendance nobody ticked them for
 */
export async function correctOwnActivity(
	db: Db,
	correction: OwnCorrection,
	today: string,
): Promise<OwnCorrectResult> {
	const refusal = await refuseOffPicker(
		db,
		correction.agentCode,
		correction.what,
		correction.helpedBy,
		today,
	);
	return refusal ?? correctActivity(db, correction, today);
}

/** the seat's own correction, refused when it carries no agent code and so no row to correct */
export async function correctOwnActivityAs(
	db: Db,
	seat: CountingSeat,
	correction: Omit<OwnCorrection, "agentCode">,
	today: string,
): Promise<OwnCorrectResult | { ok: false; reason: "no_agent_code" }> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	return correctOwnActivity(
		db,
		{ ...correction, agentCode: seat.agentCode },
		today,
	);
}

/**
 * the seat taking one of its own activities off its day. nothing is named but the row, so there is
 * no picker to hold it to — the write answers who may reach it
 */
export async function removeOwnActivityAs(
	db: Db,
	seat: CountingSeat,
	removal: { activityId: string },
	today: string,
): Promise<RemoveResult | { ok: false; reason: "no_agent_code" }> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	return removeActivity(
		db,
		{ agentCode: seat.agentCode, activityId: removal.activityId },
		today,
	);
}

/** the seat's own log, refused when it carries no agent code and so no day to log against */
export async function recordOwnActivityAs(
	db: Db,
	seat: CountingSeat,
	entry: Omit<OwnActivityDraft, "agentCode">,
	today: string,
): Promise<OwnActivityResult | { ok: false; reason: "no_agent_code" }> {
	if (seat.agentCode === null) return { ok: false, reason: "no_agent_code" };
	return recordOwnActivity(db, { ...entry, agentCode: seat.agentCode }, today);
}
