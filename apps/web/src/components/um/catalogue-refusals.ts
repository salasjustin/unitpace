import type {
	AddVariantResult,
	CreateActivityResult,
	CreateCategoryResult,
	DeleteActivityResult,
	DeleteCategoryResult,
	DeleteVariantResult,
	RenameActivityResult,
	RenameCategoryResult,
	RenameVariantResult,
} from "@/activity/compose-catalogue.server";

/**
 * every refusal the composer's nine writes can answer with, taken off the writes themselves — so
 * a reason renamed at the write is a type error here rather than a silent fall-through to generic
 * wording
 */
export type ComposeRefusal = Extract<
	| AddVariantResult
	| CreateActivityResult
	| CreateCategoryResult
	| DeleteActivityResult
	| DeleteCategoryResult
	| DeleteVariantResult
	| RenameActivityResult
	| RenameCategoryResult
	| RenameVariantResult,
	{ ok: false }
>;

/** the refusal, or null once the write went through: what every form on this screen reads back */
export const refusalIn = (
	result: { ok: true } | ComposeRefusal,
): ComposeRefusal | null => (result.ok ? null : result);

type Worded = {
	[Reason in ComposeRefusal["reason"]]: (
		refusal: Extract<ComposeRefusal, { reason: Reason }>,
	) => string;
};

const quoted = (name: string) => `“${name}”`;

/** how many activities, as every line on this screen counts them */
export const activityCount = (count: number): string =>
	count === 1 ? "1 activity" : `${count} activities`;

/** a count said with its noun, as the refusals on this screen say it */
const counted = (count: number, one: string, many: string): string =>
	`${count} ${count === 1 ? one : many}`;

const WORDING: Worded = {
	// no control on this screen can reach it: the middleware turns an agent away first
	agent_seat: () => "Only the unit manager composes the catalogue.",
	// the holder is named with the capitals it holds, which is the whole point of naming it
	duplicate_name: ({ held }) => `${quoted(held.name)} already has that name.`,
	unknown_category: () =>
		"That category is gone. Reload to see the current list.",
	unknown_activity: () =>
		"That activity is gone. Reload to see the current list.",
	category_in_use: (refusal) =>
		`It holds ${activityCount(refusal.activityCount)}. Pick where ${
			refusal.activityCount === 1 ? "it goes" : "they go"
		}, then press Delete again.`,
	unknown_move_destination: () => "That category is gone. Pick another.",
	move_into_deleted: () => "Pick a category other than this one.",
	// both sides, because they differ only in their capitals and either one is the one to rename
	move_name_clash: ({ clashes }) =>
		`Rename one side first: ${clashes
			.map((clash) => `${quoted(clash.name)} against ${quoted(clash.heldName)}`)
			.join(", ")}.`,
	unknown_variant: () =>
		"That variant is gone. Reload to see the current list.",
	built_in: () => "This variant is built in, so it stays.",
	variant_in_use: ({ loggedCount }) =>
		`Logged ${counted(loggedCount, "time", "times")}, so it can’t be deleted.`,
	variant_in_challenge: ({ challengeCount }) =>
		`Used in ${counted(challengeCount, "challenge", "challenges")}, so it can’t be deleted.`,
	activity_in_use: ({ loggedCount }) =>
		loggedCount === 1
			? "1 event is logged against it, so it stays."
			: `${loggedCount} events are logged against it, so it stays.`,
	// clearable, unlike a logged event: once no challenge row pays for it, the delete goes through
	activity_in_challenge: ({ challengeCount }) =>
		challengeCount === 1
			? "1 challenge pays points for it. Take it out of that challenge, then press Delete again."
			: `${challengeCount} challenges pay points for it. Take it out of those challenges, then press Delete again.`,
};

export function refusalWording(refusal: ComposeRefusal): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (r: ComposeRefusal) => string;
	return word(refusal);
}
