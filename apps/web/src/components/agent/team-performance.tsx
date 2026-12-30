import { useId } from "react";
import { placeWords, rangeLabel } from "@/components/challenge/format";
import {
	MemberMark,
	markTone,
	memberMark,
} from "@/components/challenge/goal-mark";
import type { ChallengeProgress } from "@/components/challenge/progress";
import { RankCrown } from "@/components/rank-crown";
import { MemberAvatar } from "@/components/um/team-rows";
import { cn } from "@/lib/utils";
import { formatPoints } from "./format";

export interface TeamPerformanceProps {
	progress: ChallengeProgress;
	/** the viewer's own code: their row is marked where it stands */
	agentCode: string;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const row = cn(
	"flex min-h-12 items-center gap-3 px-3.5 py-2.5 shadow-(--divider-bottom) md:px-5",
);
const youPill = cn(
	"flex-none whitespace-nowrap rounded-pill bg-primary px-2 py-0.5 text-tab font-semibold text-primary-foreground",
);

/**
 * a running challenge as its members read it: the team total, then everyone ranked on the
 * challenge's points, each marked against the goal when it sets one (design-system.md §Ranking rows)
 */
export function TeamPerformance({
	progress,
	agentCode,
	className,
}: TeamPerformanceProps) {
	const titleId = useId();
	const nameOf = (member: { agentCode: string; name: string | null }) =>
		member.name ?? member.agentCode;

	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			<div className="flex flex-wrap items-baseline gap-2.5">
				<h2 className="font-display text-h4" id={titleId}>
					Team performance
				</h2>
				<span className="text-caption text-muted-foreground md:text-note">
					{rangeLabel(progress.startDate, progress.endDate)}
				</span>
			</div>
			<div className="overflow-hidden rounded-lg bg-card frame md:rounded-md">
				<div className="p-3.5 shadow-(--divider-bottom) md:px-5 md:py-4.5">
					<p className="text-subtle">
						<span className="font-display text-h3 font-bold md:text-h2">
							{formatPoints(progress.total)}
						</span>
						<span className="text-muted-foreground">
							{" "}
							team points
							{progress.goal === null
								? null
								: `, ${formatPoints(progress.goal.points)} each to meet the goal`}
						</span>
					</p>
				</div>
				{/* the heads are drawn for the eye; each row's own words carry it for a screen reader */}
				<div
					aria-hidden="true"
					className="hidden gap-3 bg-(--surface-muted) px-5 py-2 text-caption text-muted-foreground shadow-(--divider-bottom) md:flex"
				>
					<span className="flex-1">Agent</span>
					<span>Points</span>
				</div>
				<ul aria-labelledby={titleId}>
					{progress.members.map((member) => {
						const isViewer = member.agentCode === agentCode;
						return (
							<li
								className={cn(
									row,
									isViewer && "bg-(--surface-muted) shadow-(--divider-bottom)",
								)}
								key={member.agentCode}
							>
								<span className="flex min-w-0 flex-1 items-center gap-2">
									<MemberAvatar name={nameOf(member)} />
									<span className="truncate text-row-title md:text-ui">
										{nameOf(member)}
									</span>
									{/* the crown says its own place to a screen reader; an uncrowned row says it here */}
									{member.crown === null ? null : (
										<span className="flex-none">
											<RankCrown place={member.crown} />
										</span>
									)}
									<span className="sr-only">
										{member.crown === null
											? placeWords(member.place, member.tied)
											: member.tied
												? ", tied"
												: null}
									</span>
									{isViewer ? <span className={youPill}>You</span> : null}
								</span>
								<span className="flex flex-none items-center gap-2 whitespace-nowrap text-right text-subtle">
									<span
										className={markTone(
											memberMark(member.points, progress.goal),
										)}
									>
										{formatPoints(member.points)}
										{/* the desktop column is headed Points; a phone row carries its own unit */}
										<span className="md:hidden"> pts</span>
									</span>
									<MemberMark goal={progress.goal} points={member.points} />
								</span>
							</li>
						);
					})}
				</ul>
			</div>
		</section>
	);
}
