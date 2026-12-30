import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { formatPoints, monthLabel, shareOf } from "@/components/agent/format";
import { MET_FILL } from "@/components/agent/promotion-gates";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { monthAfter, monthBefore } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { RecruitmentFunnelGroup } from "@/recruit/recruitment-funnel.server";
import { FilteredControl } from "./filtered-control";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const groupBar = cn(
	"h-2.5 rounded-(--radius-track) [&>[data-slot=progress-indicator]]:bg-(--slate-700)",
);
// drawn at 28px, the heading's own line, and hit at 44: the rim reaches 8px out on every side
const monthPress = cn("relative size-7 after:absolute after:-inset-2");

export interface RecruitmentFunnelSectionProps {
	/** the eight, in the funnel's order */
	groups: RecruitmentFunnelGroup[];
	/** the manila yyyy-mm the counts cover */
	month: string;
	/** the current manila yyyy-mm: nothing past it has been counted */
	currentMonth: string;
	/** the month before or after the one shown, yyyy-mm */
	onMonth: (month: string) => void;
	/** the agent filter, drawn in the header row beside the month control */
	filter?: ReactNode;
	className?: string;
}

/**
 * the journey's eight groups for a month, each a bar against the largest count. counts only: no
 * recruit is named here
 */
export function RecruitmentFunnelSection({
	groups,
	month,
	currentMonth,
	onMonth,
	filter,
	className,
}: RecruitmentFunnelSectionProps) {
	const titleId = useId();
	const previous = useRef<HTMLButtonElement>(null);
	const largest = Math.max(0, ...groups.map((group) => group.count));
	const atCurrent = month >= currentMonth;

	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
					<h2 className="font-display text-h4" id={titleId}>
						Recruitment funnel
					</h2>
					<span className="text-note text-muted-foreground">
						counted from each recruit’s steps
					</span>
				</div>
				<FilteredControl className="gap-x-4 gap-y-2" filter={filter}>
					{/* the name leads, so neither press moves under the pointer as the name's width changes */}
					<div className="flex items-center gap-2">
						<span aria-live="polite" className="mr-1 text-ui">
							{monthLabel(month)} {month.slice(0, 4)}
						</span>
						<Button
							aria-label="Previous month"
							className={monthPress}
							onClick={() => onMonth(monthBefore(month))}
							ref={previous}
							size="icon-sm"
							type="button"
							variant="ghost"
						>
							<ChevronLeftIcon aria-hidden="true" />
						</Button>
						<Button
							aria-label="Next month"
							className={monthPress}
							disabled={atCurrent}
							onClick={() => {
								const next = monthAfter(month);
								// landing on the current month shuts this press, which would drop focus to the page
								if (next >= currentMonth) previous.current?.focus();
								onMonth(next);
							}}
							size="icon-sm"
							type="button"
							variant="ghost"
						>
							<ChevronRightIcon aria-hidden="true" />
						</Button>
					</div>
				</FilteredControl>
			</div>

			<div className="flex flex-col gap-3.5 rounded-lg bg-card p-5 shadow-(--ring-default)">
				{/* one grid owns the four columns from 768 up, so every bar starts where the longest name ends;
			    on a phone each group stacks its name and count over the bar, then its note */}
				<ol className="flex flex-col gap-3 md:grid md:grid-cols-[max-content_minmax(0,1fr)_max-content_max-content] md:gap-x-3.5 md:gap-y-1.5">
					{groups.map((group) => {
						const coded = group.id === "coding";
						return (
							<li
								className="grid grid-cols-[minmax(0,1fr)_max-content] items-center max-md:gap-x-3 max-md:gap-y-1 md:col-span-full md:min-h-7 md:grid-cols-subgrid"
								key={group.id}
							>
								<span className="text-ui max-md:col-start-1 max-md:row-start-1">
									{group.name}
								</span>
								{/* the count beside it carries the reading; the bar is the same fact drawn */}
								<Progress
									aria-hidden="true"
									className={cn(
										groupBar,
										"max-md:col-span-2 max-md:row-start-2",
										coded && MET_FILL,
									)}
									value={largest === 0 ? 0 : (group.count / largest) * 100}
								/>
								<span className="text-right font-display text-p font-bold tabular-nums max-md:col-start-2 max-md:row-start-1">
									{formatPoints(group.count)}
								</span>
								<span className="text-caption font-regular text-muted-foreground max-md:col-span-2 max-md:empty:hidden">
									{groupNote(group)}
								</span>
							</li>
						);
					})}
				</ol>

				{largest === 0 ? (
					<p className="text-note text-muted-foreground">
						No recruits moved this month.
					</p>
				) : null}
			</div>
		</section>
	);
}

/**
 * the line beside a count: how a career preview is attended, and what every later group
 * kept of the one before it. a hop off a group that counted nothing has no reading
 */
function groupNote(group: RecruitmentFunnelGroup): string {
	if (group.id === "career-preview") return "by session or table top";
	if (group.ofBefore === null) return "";
	return `${shareOf(group.ofBefore, 100).label} of the stage before`;
}
