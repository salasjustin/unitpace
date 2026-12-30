import type { ChallengeGoal } from "@/challenge/compose-challenge.server";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { type MemberStanding, standingsOf } from "./standings";

/** where a challenge stands on a day: its field ranked, the team total, and the goal each member reads against */
export interface ChallengeProgress {
	id: string;
	title: string;
	// manila calendar dates, yyyy-mm-dd; the end date is a challenge day
	startDate: string;
	endDate: string;
	/** each member's own; null where the challenge sets none */
	goal: ChallengeGoal | null;
	total: number;
	/** points first, then name */
	members: MemberStanding[];
}

/** a running challenge as a member reads it: its field ranked through `standingsOf` */
export function runningProgress(
	challenge: RunningChallenge,
): ChallengeProgress {
	const { id, title, startDate, endDate, goal, members } = challenge;
	return { id, title, startDate, endDate, goal, ...standingsOf(members) };
}
