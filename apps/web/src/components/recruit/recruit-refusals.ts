import type { ConvertRecruitResult } from "@/auth/recruit-conversion.server";
import { MONTH_CLOSED } from "@/components/agent/history-refusals";
import type {
	AddRecruitResult,
	AddUnitRecruitResult,
	LinkRecruitResult,
	RemoveRecruitResult,
} from "@/recruit/off-app.server";
import type {
	LogTableTopResult,
	SetRecruitAgentCodeResult,
	SetRecruitExamRouteResult,
	TickRecruitItemResult,
	UntickRecruitItemResult,
} from "@/recruit/recruit-record.server";

/**
 * every refusal a recruit's page can be answered with, taken off the four writes themselves, so a
 * reason renamed there is a type error here rather than a fall-through to generic wording
 */
export type RecruitRefusal = Extract<
	| TickRecruitItemResult
	| UntickRecruitItemResult
	| SetRecruitExamRouteResult
	| SetRecruitAgentCodeResult,
	{ ok: false }
>;

/** a write that threw rather than answered: the network, or a session that ended mid-press */
export const SAVE_FAILED = "That didn’t save. Try again.";

type Worded = {
	[Reason in RecruitRefusal["reason"]]: (
		refusal: Extract<RecruitRefusal, { reason: Reason }>,
	) => string;
};

const WORDING: Worded = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: () =>
		"Only the unit manager or the admin records a recruit’s progress.",
	unknown_recruit: () =>
		"This recruit is no longer on the list. Reload the page.",
	unknown_item: () =>
		"That requirement is gone. Reload the page, then try again.",
	date_required: () => "Pick the date first.",
	receipt_required: () => "Enter the OR number first.",
	// no control here sends one: only a payment row carries the receipt box
	receipt_not_taken: () => "This requirement takes no OR number.",
	from_import: () => "Date coded comes from the Agent List import.",
	set_by_agent_code: () => "Agent code is done once a code is saved.",
	future_day: () => "Pick today or an earlier day.",
	agent_code_taken: ({ holder }) =>
		`${holder.name} already has this agent code.`,
	agent_code_is_a_seat: ({ seat }) =>
		`This is ${seat.name}’s agent code: they’re already in the unit.`,
	// only a page read before the conversion reaches it: once they are an agent the code is text
	already_a_seat: () =>
		"They’re an agent now, so their agent code can’t change here. Reload the page.",
};

export function recruitRefusal(refusal: RecruitRefusal): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (r: RecruitRefusal) => string;
	return word(refusal);
}

/** why a recruit can't be made an agent yet: said in place of the press, and again as its refusal */
export const NOT_CODED_YET =
	"Once the Agent List import carries their code, you can make them an agent.";
export const NOT_SIGNED_IN_YET =
	"They need to sign in once before they can become an agent.";
export const NOT_ON_APP_YET =
	"They need to sign up on the app before they can become an agent.";

type ConversionRefusal = Extract<ConvertRecruitResult, { ok: false }>;

// apart from the page's other writes: already_a_seat means converted before here, not a code held
const CONVERSION_WORDING: Record<ConversionRefusal["reason"], string> = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: "Only the unit manager or the admin makes a recruit an agent.",
	unknown_recruit: "This recruit is no longer on the list. Reload the page.",
	already_a_seat: "They’re already an agent. Reload the page to see it.",
	not_signed_in: NOT_SIGNED_IN_YET,
	not_on_app: NOT_ON_APP_YET,
	not_coded: NOT_CODED_YET,
	code_on_a_seat:
		"Someone already in the unit has this agent code. Check the code under Coding.",
	code_changed:
		"Their agent code changed while this was saving. Check the code under Coding, then try again.",
};

export const conversionRefusal = (refusal: ConversionRefusal): string =>
	CONVERSION_WORDING[refusal.reason];

type AddRefusal = Extract<
	AddRecruitResult | AddUnitRecruitResult,
	{ ok: false }
>;

const ADD_WORDING: Record<AddRefusal["reason"], string> = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: "Only the unit manager or the admin adds a recruit for an agent.",
	no_agent_code: "Only a seat with an agent code has recruits of its own.",
	unknown_agent: "That agent isn’t in the unit. Pick another.",
	delisted_agent: "That agent has left the unit. Pick another.",
};

export const addRecruitRefusal = (refusal: AddRefusal): string =>
	ADD_WORDING[refusal.reason];

type TableTopRefusal = Extract<LogTableTopResult, { ok: false }>;

const TABLE_TOP_WORDING: Record<TableTopRefusal["reason"], string> = {
	no_agent_code: "Only a seat with an agent code has recruits of its own.",
	unknown_recruit: "This recruit is no longer on your list. Reload the page.",
	future_day: "Pick today or an earlier day.",
	month_closed: MONTH_CLOSED,
	already_done: "Their career preview is already done.",
};

export const tableTopRefusal = (refusal: TableTopRefusal): string =>
	TABLE_TOP_WORDING[refusal.reason];

type RemoveRefusal = Extract<RemoveRecruitResult, { ok: false }>;

const REMOVE_WORDING: Record<RemoveRefusal["reason"], string> = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: "Only the unit manager or the admin removes a recruit.",
	unknown_recruit: "This recruit is no longer on the list. Reload the page.",
	on_app: "They’re on the app now, so their record stays.",
	has_progress: "They have a step done, so their record stays.",
};

export const removeRecruitRefusal = (refusal: RemoveRefusal): string =>
	REMOVE_WORDING[refusal.reason];

type LinkRefusal = Extract<LinkRecruitResult, { ok: false }>;

const LINK_WORDING: Record<LinkRefusal["reason"], string> = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: "Only the unit manager or the admin links two records.",
	unknown_recruit: "One of the two records is gone. Reload the page.",
	different_inviter: "Different agents invited these two. Reload the page.",
	// the picker shows on a sign-up's page alone
	sign_up_off_app: "This recruit isn’t on the app, so there’s nothing to link.",
	not_off_app: "That record is on the app now. Reload the page.",
};

export const linkRecruitRefusal = (refusal: LinkRefusal): string =>
	LINK_WORDING[refusal.reason];
