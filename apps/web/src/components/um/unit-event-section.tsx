import { type ReactNode, useId } from "react";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type {
	UnitEventGroup,
	UnitEventRemoveResult,
	UnitEventResult,
} from "@/activity/unit-event.server";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import { FilteredControl } from "./filtered-control";
import {
	type UnitEventEntry,
	type UnitEventRow,
	UnitEventSheet,
} from "./unit-event-sheet";

/**
 * the three writes *Log a unit activity* makes. each answers with the write's own outcome rather
 * than throwing, so a refusal is worded at the control that made it; each re-reads the page on
 * success, which is also what lets a second press on an already-emptied group go through
 */
export interface UnitEventActions {
	onLog(entry: UnitEventEntry): Promise<UnitEventResult>;
	onUntick(row: UnitEventRow): Promise<UnitEventRemoveResult>;
	onRemoveEvent(rows: UnitEventRow[]): Promise<UnitEventRemoveResult>;
}

export interface UnitEventSectionProps extends UnitEventActions {
	/** what the catalogue says the unit records; empty leaves nothing to log */
	activities: CatalogueCategory[];
	/** the whole unit in force today, the um among them, in the alphabet the read gives them */
	attendees: HelperChoice[];
	/** the unit's own events over the days the open month still holds, newest day first */
	events: UnitEventGroup[];
	/** the manila day the screen is read on, and the latest day an event may be dated */
	today: string;
	/** the agent filter, drawn in the header row beside the Log press */
	filter?: ReactNode;
	className?: string;
}

/**
 * the unit events section under Activities' cards: what the unit logs for the whole room, and what it has
 * already logged this month. the press and the list are one surface, since a logged event is the
 * same thing the press makes.
 */
export function UnitEventSection({
	activities,
	attendees,
	events,
	today,
	onLog,
	onUntick,
	onRemoveEvent,
	filter,
	className,
}: UnitEventSectionProps) {
	const titleId = useId();

	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
				<h2 className="font-display text-h4" id={titleId}>
					Unit events
				</h2>
				<FilteredControl
					className="justify-end gap-x-3 gap-y-2"
					filter={filter}
				>
					{activities.length === 0 ? null : (
						<UnitEventSheet
							activities={activities}
							attendees={attendees}
							group={null}
							onLog={onLog}
							onRemoveEvent={onRemoveEvent}
							onUntick={onUntick}
							today={today}
						/>
					)}
				</FilteredControl>
			</div>
			{events.length === 0 ? (
				<p className="text-note text-muted-foreground">
					Nothing logged this month.
				</p>
			) : (
				<div className="flex flex-col rounded-md bg-card frame">
					{events.map((group) => (
						<UnitEventSheet
							activities={activities}
							attendees={attendees}
							group={group}
							// the day, the type and the room's variants are what the read groups on, so
							// this is that grouping and not a key of the screen's own; a removal still names ids
							key={[
								group.date,
								group.activityTypeId,
								...group.roomVariantIds,
							].join("\t")}
							onLog={onLog}
							onRemoveEvent={onRemoveEvent}
							onUntick={onUntick}
							today={today}
						/>
					))}
				</div>
			)}
		</section>
	);
}
