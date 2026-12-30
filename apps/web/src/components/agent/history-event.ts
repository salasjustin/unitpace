import type {
	HistoryEvent,
	HistoryWhat,
} from "@/activity/activity-history.server";
import type {
	CatalogueActivity,
	CatalogueCategory,
} from "@/activity/catalogue.server";
import type { ClientStep } from "@/activity/funnels";
import type { ApproachPurpose } from "@/db/schema";

/**
 * the client steps as a line words them: the step, and the preposition that carries the agent's
 * own alias for the person it was on
 */
const CLIENT_STEP: Record<ClientStep, { name: string; joiner: string }> = {
	presented: { name: "Presented", joiner: "to" },
	closed: { name: "Closed", joiner: "with" },
	submitted: { name: "Submitted", joiner: "for" },
};

/** the approach's noun is the funnel's own, so a day of taps counts inside the phrase */
const approachPhrase = (count: number, purpose: ApproachPurpose | null) =>
	`${count} ${count === 1 ? "approach" : "approaches"}${purpose === null ? "" : ` to ${purpose}`}`;

/** what a borrowed row says: the colleague whose activity it is, and what they were doing */
const helpedPhrase = (what: HistoryWhat, name: string) =>
	// a tag hangs off a presentation or a practice meeting and nothing else, so a borrowed funnel
	// step is a presentation and its verb needs no lookup
	what.activityTypeId === undefined
		? `You helped ${name} present`
		: `You helped ${name} with ${what.activityName}`;

/**
 * one event as the row reads it, in parts rather than as one strung-together line: a separator
 * chain of four facts is unreadable at a phone's width, so each fact is its own element on the row
 */
export interface EventReading {
	/** what happened, as one phrase — a preposition may carry a person into it, nothing else does */
	what: string;
	/** the person the preposition carries, split off so the row can lead to them alone */
	person?: { lead: string; alias: string };
	/** what it was logged with, and who helped: one tag each, laid out as a set */
	tags: string[];
	/** how many times the day repeated it, or null where the phrase itself already counts them */
	repeat: number | null;
}

/** one event as the row reads it */
export function readEvent(event: HistoryEvent): EventReading {
	const { what, cause, helper } = event;
	const count = event.activityIds.length;
	const repeat = count > 1 ? count : null;
	const tags = [
		...(what.activityTypeId === undefined ? [] : what.variantNames),
		...(helper === null ? [] : [`with ${helper.name}`]),
	];
	if (cause.by === "helper") {
		return { what: helpedPhrase(what, cause.name), tags, repeat };
	}
	if (what.activityTypeId !== undefined) {
		// the um names the activity and the variants answer its questions: two kinds of fact, so
		// the name stands alone and the answers are tags. nothing here pluralises either
		return { what: what.activityName, tags, repeat };
	}
	if (what.funnelStep === "approached") {
		return {
			what: approachPhrase(count, what.purpose),
			tags,
			repeat: null,
		};
	}
	const step = CLIENT_STEP[what.funnelStep];
	if (what.clientAlias === null) return { what: step.name, tags, repeat };
	const lead = `${step.name} ${step.joiner}`;
	return {
		what: `${lead} ${what.clientAlias}`,
		person: { lead, alias: what.clientAlias },
		tags,
		repeat,
	};
}

/** what a correction restates on one line: an activity's own questions, or an approach's tag */
export type EventQuestions =
	| { kind: "activity"; activity: CatalogueActivity }
	| { kind: "approach"; purpose: ApproachPurpose | null };

/**
 * the questions a correction of this line would ask, or null where it has none to ask. a folded
 * line is the first null: *which of the twelve* has no answer, and taking one off is the press it
 * offers instead. a client's move is the second — the endpoint cannot name a client, so that
 * correction lives on the client's own page
 */
export function eventQuestions(
	event: HistoryEvent,
	loggable: readonly CatalogueCategory[],
): EventQuestions | null {
	if (!event.correctable || event.activityIds.length > 1) return null;
	const what = event.what;
	if (what.activityTypeId === undefined) {
		return what.funnelStep === "approached"
			? { kind: "approach", purpose: what.purpose }
			: null;
	}
	const activity = loggable
		.flatMap((group) => group.activities)
		.find((offer) => offer.id === what.activityTypeId);
	// an activity the picker no longer offers, and one that asks nothing at all, each leave a
	// correction with nothing to change
	return activity === undefined || activity.axes.length === 0
		? null
		: { kind: "activity", activity };
}
