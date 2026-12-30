import type {
	AddJourneyItemResult,
	MoveJourneyItemResult,
	RenameJourneyItemResult,
	ReorderJourneyItemsResult,
} from "@/recruit/journey.server";

/**
 * every refusal the journey's four writes answer with, taken off the writes themselves, so a reason
 * renamed there is a type error here rather than a fall-through to generic wording
 */
export type JourneyRefusal = Extract<
	| AddJourneyItemResult
	| RenameJourneyItemResult
	| ReorderJourneyItemsResult
	| MoveJourneyItemResult,
	{ ok: false }
>;

/** the refusal, or null once the write went through */
export const refusalIn = (
	result: { ok: true } | JourneyRefusal,
): JourneyRefusal | null => (result.ok ? null : result);

type Worded = {
	[Reason in JourneyRefusal["reason"]]: (
		refusal: Extract<JourneyRefusal, { reason: Reason }>,
		/** the group the name was checked in: the item's own, or the one it was moving to */
		groupName: string,
	) => string;
};

const quoted = (name: string) => `“${name}”`;

const WORDING: Worded = {
	// no control here reaches it: the um area turns an agent away first
	agent_seat: () => "Only the unit manager or the admin changes the journey.",
	// the holder is named with the capitals it holds, which is the point of naming it
	duplicate_name: ({ held }, groupName) =>
		`${groupName} already has ${quoted(held.name)}.`,
	fixed_item: ({ item }) =>
		`${quoted(item.name)} stays where it is: the coding pair is fixed, and nothing moves past it.`,
	wrong_items: () =>
		"This group changed since the page loaded. Reload the page, then try again.",
	unknown_item: () =>
		"That requirement is gone. Reload the page, then try again.",
};

export function refusalWording(
	refusal: JourneyRefusal,
	groupName: string,
): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (
		r: JourneyRefusal,
		groupName: string,
	) => string;
	return word(refusal, groupName);
}
