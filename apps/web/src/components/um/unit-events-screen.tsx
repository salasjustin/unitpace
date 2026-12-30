import type { ReactNode } from "react";
import type { UnitEventsTab } from "@/home/activities.server";
import { type UnitEventActions, UnitEventSection } from "./unit-event-section";

export interface UnitEventsScreenProps extends UnitEventActions {
	unitEvents: UnitEventsTab;
	/** the agent filter, drawn in the section's header row beside the Log press */
	filter?: ReactNode;
	className?: string;
}

/** the unit events section under Activities' cards: what the unit has logged for the whole room, and the press to log more */
export function UnitEventsScreen({
	unitEvents,
	filter,
	className,
	...actions
}: UnitEventsScreenProps) {
	return (
		<UnitEventSection
			activities={unitEvents.unitActivities}
			attendees={unitEvents.attendees}
			className={className}
			events={unitEvents.unitEvents}
			filter={filter}
			today={unitEvents.date}
			{...actions}
		/>
	);
}
