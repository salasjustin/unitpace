import type {
	CatalogueCategory,
	Occupation,
} from "@/activity/catalogue.server";
import type { ApproachDeltas } from "@/activity/funnels";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import { ApproachesCounter } from "./approaches-counter";
import { dateLineLabel, shortDateLineLabel } from "./format";
import {
	type LogActivityEntry,
	LogActivitySheet,
	type LogOutcome,
} from "./log-activity-sheet";
import {
	ScheduleAppointmentSheet,
	type ScheduleDraft,
	type ScheduleOutcome,
} from "./schedule-appointment-sheet";

export interface AgentHomeProps {
	/** null on a seat with no agent code: an admin who does not sell */
	today: ApproachDay | null;
	/** what a burst of taps on the approaches counter is written with */
	onAdjust(deltas: ApproachDeltas): Promise<void>;
	/** what *Log activity* offers: the activities the agent records themselves, by category */
	loggable: CatalogueCategory[];
	/** writes one of those, and answers rather than throwing so the sheet can word a refusal */
	onLog(entry: LogActivityEntry): Promise<LogOutcome>;
	/** who a practice meeting may credit; the sheet leaves the control out while it is empty */
	helpers: HelperChoice[];
	/** what *Schedule an appointment* offers as the client's job; the picker is left out while it is empty */
	occupations: Occupation[];
	/** starts the client, and answers rather than throwing so the sheet can word a refusal */
	onSchedule(draft: ScheduleDraft): Promise<ScheduleOutcome>;
	className?: string;
}

export function AgentHome({
	today,
	onAdjust,
	loggable,
	onLog,
	helpers,
	occupations,
	onSchedule,
	className,
}: AgentHomeProps) {
	return (
		<div className={cn("@container/home flex flex-col gap-4", className)}>
			{/* the drawn screen carries no page title; the date line heads it */}
			<h1 className="sr-only">Home</h1>
			{today === null ? (
				<p className="text-note text-muted-foreground">
					There's nothing to count on this seat.
				</p>
			) : (
				<>
					<p className="font-display text-h4">
						<span className="sm:hidden">{shortDateLineLabel(today.date)}</span>
						<span className="hidden sm:inline">
							{dateLineLabel(today.date)}
						</span>
					</p>
					{/* the counter holds the ledger, so a tap re-renders it and nothing else here */}
					<ApproachesCounter onAdjust={onAdjust} today={today} />
					{/* the drawn order: the meeting that starts a client, then the day's own log */}
					<ScheduleAppointmentSheet
						occupations={occupations}
						onSchedule={onSchedule}
					/>
					{loggable.length === 0 ? null : (
						<LogActivitySheet
							helpers={helpers}
							loggable={loggable}
							onLog={onLog}
							today={today.date}
						/>
					)}
				</>
			)}
		</div>
	);
}
