import type { ChallengeGoal } from "@/challenge/compose-challenge.server";
import { formatPoints } from "@/components/agent/format";
import { metPill } from "@/components/agent/promotion-cards";
import { cn } from "@/lib/utils";
import { isMet } from "./format";

/** one member's standing against the goal: met or short, and null with no goal to measure against */
export function memberMark(
	points: number,
	goal: ChallengeGoal | null,
): "met" | "short" | null {
	if (goal === null) return null;
	return isMet(points, goal) ? "met" : "short";
}

/** the figure's ink: green at the pass mark, orange below it (decisions.md §No pace) */
export const markTone = (mark: "met" | "short" | null) =>
	cn(mark === "met" && "text-met", mark === "short" && "text-short");

/**
 * what the colour says, in words: the met pill on screen, or how far short for a screen reader —
 * the orange figure is the short mark's only visible sign, beside rows that carry the pill
 */
export function MemberMark({
	points,
	goal,
}: {
	points: number;
	goal: ChallengeGoal | null;
}) {
	const mark = memberMark(points, goal);
	if (mark === null || goal === null) return null;
	if (mark === "met") return <span className={metPill}>Met</span>;
	return (
		<span className="sr-only">
			, {formatPoints(goal.points - points)} short of the goal
		</span>
	);
}
