import type {
	correctOwnActivityAs,
	removeOwnActivityAs,
} from "@/activity/log-activity.server";

/** the correction's own answer, the seat carrying no agent code included */
export type CorrectEventOutcome = Awaited<
	ReturnType<typeof correctOwnActivityAs>
>;

/** the same for taking one off */
export type RemoveEventOutcome = Awaited<
	ReturnType<typeof removeOwnActivityAs>
>;

/**
 * taken off the writes themselves rather than listed here, so a reason renamed or added at the
 * write is a missing key in the maps below instead of a silent fall-through to generic wording
 */
type CorrectRefusal = Extract<CorrectEventOutcome, { ok: false }>["reason"];
type RemoveRefusal = Extract<RemoveEventOutcome, { ok: false }>["reason"];

/** the month rule both writes enforce, worded once for both */
export const MONTH_CLOSED =
	"That month is closed. You can fix days in this month, and last month's up to the 5th.";

const CORRECTION_WORDING: Record<CorrectRefusal, string> = {
	already_superseded:
		"This one has already been corrected. Reload Activity to see it.",
	client_pairing: "Fix a client's move on that client's page.",
	future_day: "That day hasn't started yet.",
	month_closed: MONTH_CLOSED,
	no_agent_code: "There is nothing to correct on this seat.",
	not_an_agent_activity: "That one isn't yours to log. Pick another.",
	not_creditable:
		"Only a presentation or a practice meeting credits a helper. Take this off and log it again.",
	purpose_needs_approach: "Only an approach carries a purpose.",
	// the tag rides along unchanged, so the seat that has left is the one already on the row
	unknown_helper:
		"The agent tagged on this has left the unit. Take it off and log it again.",
	unknown_activity: "This one is already gone. Reload Activity.",
	unknown_variant: "That answer is gone. Pick another.",
	unit_activity: "The unit records that one. Pick another.",
};

const REMOVAL_WORDING: Record<RemoveRefusal, string> = {
	already_superseded:
		"This one has already been corrected. Reload Activity to see it.",
	client_pairing: "Take a client's move off on that client's page.",
	future_day: "That day hasn't started yet.",
	month_closed: MONTH_CLOSED,
	no_agent_code: "There is nothing to take off on this seat.",
	not_creditable: "That one isn't yours to take off.",
	purpose_needs_approach: "That one isn't yours to take off.",
	unit_activity: "Your UM records that one. Only they can take it off.",
	unknown_activity: "This one is already gone. Reload Activity.",
};

/** what the press didn't say: the write never reached, so the row still stands */
export const PRESS_FAILED = "That didn't save. Try again.";

export const correctionWording = (refusal: CorrectRefusal): string =>
	CORRECTION_WORDING[refusal];

export const removalWording = (refusal: RemoveRefusal): string =>
	REMOVAL_WORDING[refusal];
