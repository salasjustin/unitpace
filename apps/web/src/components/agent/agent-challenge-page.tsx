import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { PrizeCard } from "@/components/challenge/prize-card";
import { runningProgress } from "@/components/challenge/progress";
import { cn } from "@/lib/utils";
import { TeamPerformance } from "./team-performance";

export interface AgentChallengePageProps {
	/** one running challenge the viewer is a member of */
	challenge: RunningChallenge;
	/** the viewer's own code: their row is marked where it stands */
	agentCode: string;
	className?: string;
}

/** a running challenge as a member opens it from Home: its prize, then everyone's standing in it */
export function AgentChallengePage({
	challenge,
	agentCode,
	className,
}: AgentChallengePageProps) {
	return (
		<div className={cn("flex flex-col gap-4", className)}>
			<h1 className="font-display text-h3">{challenge.title}</h1>
			{challenge.prize === null ? null : <PrizeCard prize={challenge.prize} />}
			<TeamPerformance
				agentCode={agentCode}
				progress={runningProgress(challenge)}
			/>
		</div>
	);
}
