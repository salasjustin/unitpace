import { PlusIcon } from "lucide-react";
import { Slot } from "radix-ui";
import { type ReactElement, useState } from "react";
import type { ChallengeSummary } from "@/challenge/compose-challenge.server";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import {
	type ChallengePhase,
	phaseOf,
	rangeLabel,
	startsInLabel,
} from "./format";
import {
	NewChallengeDialog,
	type NewChallengeDialogProps,
} from "./new-challenge-dialog";

interface ChallengesListOwnProps {
	/** the latest start first, as the read gives them */
	challenges: ChallengeSummary[];
	/** manila yyyy-mm-dd */
	today: string;
	/** a challenge's own link, carrying its title and where it goes, so this stays router-free */
	challengeLink: (challenge: ChallengeSummary) => ReactElement;
	className?: string;
}

/** the list's own, and what the new challenge modal takes, handed through */
export type ChallengesListProps = ChallengesListOwnProps &
	Omit<NewChallengeDialogProps, "onOpenChange">;

const PHASE_ORDER: ChallengePhase[] = ["running", "upcoming", "ended"];
const PHASE_TITLE: Record<ChallengePhase, string> = {
	running: "Running",
	upcoming: "Upcoming",
	ended: "Ended",
};

/** the unit's own challenges as one grid, the door to a new one first, running before upcoming before ended */
export function ChallengesList({
	challenges,
	today,
	challengeLink,
	className,
	...door
}: ChallengesListProps) {
	const [creating, setCreating] = useState(false);
	useFocusReturn(creating);
	// sort is stable, so each phase keeps the read's latest-start-first order
	const ordered = challenges
		.map((challenge) => ({ challenge, phase: phaseOf(challenge, today) }))
		.sort(
			(a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase),
		);
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<h1 className="sr-only">Challenges</h1>
			<ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
				<li className="flex">
					<button
						aria-haspopup="dialog"
						className={createBox}
						onClick={() => setCreating(true)}
						type="button"
					>
						<PlusIcon aria-hidden="true" className="size-4" />
						New challenge
					</button>
				</li>
				{ordered.map(({ challenge, phase }) => (
					<li className={cardBox} key={challenge.id}>
						<span className="flex items-start gap-3">
							{/* the link covers the card, so the whole card is the target */}
							<Slot.Root className="min-w-0 flex-1 font-display text-h4 no-underline outline-none after:absolute after:inset-0">
								{challengeLink(challenge)}
							</Slot.Root>
							<span className={cn(pill, PHASE_PILL[phase])}>
								{PHASE_TITLE[phase]}
							</span>
						</span>
						<span className="text-note text-muted-foreground">
							{rangeLabel(challenge.startDate, challenge.endDate, {
								year: true,
							})}
							{phase === "upcoming"
								? `, starts ${startsInLabel(challenge.startDate, today)}`
								: null}
						</span>
					</li>
				))}
			</ul>

			{creating ? (
				<NewChallengeDialog {...door} onOpenChange={setCreating} />
			) : null}
		</div>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const cardBox = cn(
	"relative flex min-h-24 flex-col justify-center gap-1 rounded-md bg-card px-5 py-4 shadow-(--ring-default)",
	"hover:bg-muted has-[:focus-visible]:shadow-(--ring-focus)",
);
const createBox = cn(
	"flex min-h-24 flex-1 items-center justify-center gap-2 rounded-md border border-input border-dashed px-5 py-4 text-ui font-semibold outline-none",
	"hover:bg-muted focus-visible:shadow-(--ring-focus)",
);
const pill = cn(
	"flex-none whitespace-nowrap rounded-pill px-2 py-0.5 text-caption font-semibold",
);
const PHASE_PILL: Record<ChallengePhase, string> = {
	running: cn("bg-primary text-primary-foreground"),
	upcoming: cn("bg-secondary text-(--text-subtle)"),
	ended: cn("bg-secondary text-muted-foreground"),
};
