import { ChevronRightIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { placeWords } from "@/components/challenge/format";
import { standingsOf } from "@/components/challenge/standings";
import { cn } from "@/lib/utils";
import { formatPoints, shortDayLabel } from "./format";

/** what the caller spreads onto its router's link: the whole line is the one target */
export type ChallengeLinkProps = { className: string; children: ReactNode };

export interface ChallengeLinesProps {
	/** in the order the read gives them: soonest to end first */
	challenges: RunningChallenge[];
	/** the viewer's own code: each line reads their standing, not the field's */
	agentCode: string | null;
	/** the line's link on to the challenge's own page, so this stays router-free */
	challengeLink: (
		challenge: RunningChallenge,
		props: ChallengeLinkProps,
	) => ReactElement;
	className?: string;
}

/**
 * the head of Activity: one line per running challenge the agent is in, each with where they stand in
 * it, opening its standings. nothing at all while they are in none
 */
export function ChallengeLines({
	challenges,
	agentCode,
	challengeLink,
	className,
}: ChallengeLinesProps) {
	if (challenges.length === 0) return null;
	return (
		<nav
			aria-label="Your challenges"
			className={cn("overflow-hidden rounded-lg bg-card", className)}
		>
			<ul>
				{challenges.map((challenge) => (
					<li className="not-last:shadow-(--divider-bottom)" key={challenge.id}>
						{challengeLink(challenge, {
							className: cn(
								"flex min-h-13 items-center gap-2.5 px-3.5 py-2.5 no-underline outline-none hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
							),
							children: (
								<>
									<span className="flex min-w-0 flex-1 flex-col">
										<span className="text-ui font-semibold">
											{challenge.title}
										</span>
										<span className="text-caption font-regular text-muted-foreground">
											{standingLine(challenge, agentCode)}
										</span>
									</span>
									<ChevronRightIcon
										aria-hidden="true"
										className="size-4 shrink-0 text-(--text-placeholder)"
									/>
								</>
							),
						})}
					</li>
				))}
			</ul>
		</nav>
	);
}

/**
 * the viewer against the goal — `7 of 10 pts, ends 15 Apr` — or their place in the field without
 * one: `2nd with 268 pts, ends 15 Apr`. the screens print no tie, and no place before a point
 */
function standingLine(
	challenge: RunningChallenge,
	agentCode: string | null,
): string {
	const ends = `ends ${shortDayLabel(challenge.endDate)}`;
	const you = standingsOf(challenge.members).members.find(
		(member) => member.agentCode === agentCode,
	);
	if (you === undefined) return ends;
	const points = formatPoints(you.points);
	if (challenge.goal)
		return `${points} of ${formatPoints(challenge.goal.points)} pts, ${ends}`;
	if (you.points === 0) return `No points yet, ${ends}`;
	return `${placeWords(you.place, false)} with ${points} pts, ${ends}`;
}
