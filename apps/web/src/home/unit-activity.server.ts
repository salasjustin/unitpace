import { and, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agent, user } from "@/db/schema";

/** the window a read covers: one day, a week, the month to date, or a span through today */
export interface DateSpan {
	start: string;
	end: string;
}

/**
 * the last day an agent counts in the active team: the termination date, or the day before they
 * were tagged inactive, whichever comes first. null while neither is set. an inactive agent leaves
 * active counts, denominators and rankings from the day the tag is set, and their earlier days
 * stay on the roster; clearing the tag removes the end date, so they count everywhere again
 */
export const serviceEnd = sql<string | null>`case
	when ${agent.inactiveSince} is null then ${agent.terminationDate}
	when ${agent.terminationDate} is null then date(${agent.inactiveSince}, '-1 day')
	else min(${agent.terminationDate}, date(${agent.inactiveSince}, '-1 day'))
end`;

/** every seat carrying an agent code whose service overlaps the window */
export const rosterRows = (db: Db, span: DateSpan) =>
	db
		.select({
			seatId: user.id,
			name: user.name,
			role: user.role,
			status: user.status,
			agentCode: user.agentCode,
			appointmentDate: agent.appointmentDate,
			// the service end, so every reader of the roster drops an inactive agent from the day it is set
			terminationDate: serviceEnd,
		})
		.from(user)
		// the join stands for the code being set: a seat with none reaches no agent row
		.innerJoin(agent, eq(agent.agentCode, user.agentCode))
		.where(
			and(
				or(isNull(agent.appointmentDate), lte(agent.appointmentDate, span.end)),
				or(isNull(serviceEnd), gte(serviceEnd, span.start)),
			),
		);

export interface ServiceDates {
	appointmentDate: string | null;
	terminationDate: string | null;
}

/** whether the seat's service covers a manila day; a termination date is the last day it does */
export const inForceOn = (seat: ServiceDates, date: string) =>
	(seat.appointmentDate === null || seat.appointmentDate <= date) &&
	(seat.terminationDate === null || seat.terminationDate >= date);
