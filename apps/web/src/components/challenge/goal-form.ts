import * as z from "zod";
import {
	setChallengeGoalInput,
	setChallengePrizeInput,
} from "@/challenge/challenge-inputs";
import type {
	ChallengeGoal,
	ChallengeSummary,
} from "@/challenge/compose-challenge.server";

/** the goal as its write takes it; the form checks a typed goal by the endpoint's own rules */
const goalShape = setChallengeGoalInput.shape.goal.unwrap();

/** the goal card's boxes as typed. an empty points box is no goal */
export const goalForm = z
	.object({
		points: z.string(),
		prize: setChallengePrizeInput.shape.prize,
	})
	.transform((form, ctx) => {
		const points = form.points.trim();
		if (points === "") return { goal: null, prize: form.prize };
		const goal = goalShape.safeParse({ points: Number(points) });
		if (goal.success) return { goal: goal.data, prize: form.prize };
		for (const issue of goal.error.issues)
			ctx.addIssue({
				code: "custom",
				message: issue.message,
				path: issue.path,
			});
		return z.NEVER;
	});

export type GoalText = { points: string; prize: string };
export type GoalValues = { goal: ChallengeGoal | null; prize: string | null };

/** the stored goal and prize back into their boxes; none opens empty */
export const goalText = ({
	goal,
	prize,
}: Pick<ChallengeSummary, "goal" | "prize">): GoalText => ({
	points: goal === null ? "" : String(goal.points),
	prize: prize ?? "",
});

export const sameGoal = (a: ChallengeGoal | null, b: ChallengeGoal | null) =>
	a === b || (a !== null && b !== null && a.points === b.points);
