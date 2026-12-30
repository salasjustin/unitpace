import { shortDateLineLabel } from "@/components/agent/format";
import type {
	CancelRecruitSessionResult,
	EditRecruitSessionResult,
	MarkSessionAttendanceResult,
	ScheduleRecruitSessionResult,
} from "@/recruit/recruit-session.server";

/**
 * every refusal the sessions page can be answered with, taken off the four writes themselves, so a
 * reason renamed there is a type error here rather than a fall-through to generic wording
 */
export type SessionRefusal = Extract<
	| ScheduleRecruitSessionResult
	| EditRecruitSessionResult
	| CancelRecruitSessionResult
	| MarkSessionAttendanceResult,
	{ ok: false }
>;

type Worded = {
	[Reason in SessionRefusal["reason"]]: (
		refusal: Extract<SessionRefusal, { reason: Reason }>,
	) => string;
};

const inList = new Intl.ListFormat("en", { type: "conjunction" });

const WORDING: Worded = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: () =>
		"Only the unit manager or the admin schedules recruit sessions.",
	unknown_item: () =>
		"That requirement is gone. Reload the page, then try again.",
	// the picker offers dated requirements alone, so only a journey changed since the page loaded
	not_dated: () =>
		"That requirement no longer takes a date. Reload the page, then try again.",
	unknown_recruit: () =>
		"A recruit you ticked is no longer on the list. Reload the page.",
	already_done: ({ done }) =>
		`${inList.format(done.map((one) => one.name))} ${done.length === 1 ? "has" : "have"} done this already. Untick ${done.length === 1 ? "them" : "those recruits"} first.`,
	already_scheduled: ({ held }) =>
		held.length === 1 && held[0] !== undefined
			? `${held[0].name} is already down for ${shortDateLineLabel(held[0].heldOn)}.`
			: `${inList.format(held.map((one) => `${one.name} (${shortDateLineLabel(one.heldOn)})`))} are already down for another session.`,
	starts_at_required: () => "A career preview needs a start time.",
	place_or_link_required: () =>
		"A career preview needs a place, a meeting link, or both.",
	session_past: () => "This session has been held. Mark attendance instead.",
	session_not_held: () =>
		"This session hasn’t been held yet. Mark attendance on the day or after.",
	not_a_member: () =>
		"A recruit you ticked is no longer in this session. Reload the page.",
	unknown_session: () => "This session is gone. Reload the page.",
};

export function sessionRefusal(refusal: SessionRefusal): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (r: SessionRefusal) => string;
	return word(refusal);
}
