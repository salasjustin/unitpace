import type {
	AddTypedOccupationResult,
	FoldTypedOccupationResult,
	LeaveTypedOccupationResult,
} from "@/activity/occupation-sweep.server";

/**
 * every refusal the sweep's three answers can come back with, taken off the writes themselves — so
 * a reason renamed at the write is a type error here rather than a silent fall-through to generic
 * wording
 */
export type SweepRefusal = Extract<
	| AddTypedOccupationResult
	| FoldTypedOccupationResult
	| LeaveTypedOccupationResult,
	{ ok: false }
>;

type Worded = {
	[Reason in SweepRefusal["reason"]]: (
		refusal: Extract<SweepRefusal, { reason: Reason }>,
	) => string;
};

const quoted = (word: string) => `“${word}”`;

/** how many clients carry a word, as every line and toast on this screen counts them */
export const clientCount = (count: number): string =>
	count === 1 ? "1 client" : `${count} clients`;

const WORDING: Worded = {
	// no control on this screen can reach it: the middleware turns an agent away first
	agent_seat: () => "Only the unit manager sweeps occupations.",
	// the holder is named with the capitals the list holds, and the answer it leaves her is the
	// merge press on the same row
	duplicate_name: ({ held }) =>
		`${quoted(held.name)} is already an occupation. Merge into it instead.`,
	value_dismissed: () => "That one is already kept as typed.",
	value_not_typed: () => "No client types that any more.",
	unknown_occupation: () => "That occupation is gone. Pick another.",
};

export function sweepWording(refusal: SweepRefusal): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (r: SweepRefusal) => string;
	return word(refusal);
}
