import { eq } from "drizzle-orm";
import { unitWindow } from "@/activity/activity.server";
import type { Db } from "@/db/client";
import { agent, user } from "@/db/schema";
import {
	type DateSpan,
	inForceOn,
	type ServiceDates,
	serviceEnd,
} from "@/home/unit-activity.server";
import { type LoggedRow, rankOnLogged } from "./logged-rank";
import { NOTHING_LOGGED, type StepCounts, stepSums } from "./sales-funnel";

/** one agent's row: their own four steps, and the activities the table ranks them on */
export type ActivityAgentRow = LoggedRow<StepCounts>;

export interface ActivitySpan {
	/** the days read, both ends inside */
	span: DateSpan;
	/** rank order: activities logged desc, then name */
	rows: ActivityAgentRow[];
	/** the rows' column sums: the funnel's four logged steps */
	unit: StepCounts;
}

/**
 * the Sales tab's agent table and the funnel's logged steps, from the activity record, over `span`.
 *
 * **a unit-recorded row moves nothing here.** it carries no funnel step, so no card could read it
 * anyway; what it would have moved is `rankValue`, the figure the table ranks agents against each
 * other on — and the um's own tick would move all forty rows at once (ticket t14, the pm's ruling)
 */
export async function readActivitySpan(
	db: Db,
	span: DateSpan,
): Promise<ActivitySpan> {
	const [seats, rows] = await db.batch([
		unitSeats(db),
		unitWindow(db, span.end, span.start),
	]);
	const figures = new Map(
		seats
			.map((seat) => ({ ...seat, ...nothingTallied() }))
			.map((seat) => [seat.agentCode, seat]),
	);
	tallyWindow(rows, figures);
	// a seat that has left stays on for what it logged in the span; one that logged nothing there goes
	const field = [...figures.values()].filter(
		(seat) => seat.logged > 0 || inForceOn(seat, span.end),
	);
	return { span, rows: rankOnLogged(field), unit: stepSums(field) };
}

/** one agent's figures off the window: their four steps, and every activity counted to them */
export interface AgentTally {
	counts: StepCounts;
	logged: number;
}

export const nothingTallied = (): AgentTally => ({
	counts: { ...NOTHING_LOGGED },
	logged: 0,
});

export type WindowActivity = Awaited<ReturnType<typeof unitWindow>>[number];

/** a tally beside the service end it stops counting after */
export type ServingTally = AgentTally & Pick<ServiceDates, "terminationDate">;

/**
 * adds the window's rows onto the tallies of the agents keyed in `tallies`; a row naming nobody
 * there moves nothing. the one place a window row becomes a figure, so the Sales tab and the agent page
 * cannot count the same row two ways.
 *
 * a row dated past an agent's service end counts to nobody, their own or as helper: an inactive
 * agent still signs in and logs, and what they log from the tag day on stays off every figure
 */
export function tallyWindow(
	rows: readonly WindowActivity[],
	tallies: ReadonlyMap<string, ServingTally>,
): void {
	const servingOn = (code: string | null, date: string) => {
		const seat = code === null ? undefined : tallies.get(code);
		return seat !== undefined &&
			(seat.terminationDate === null || seat.terminationDate >= date)
			? seat
			: undefined;
	};
	for (const row of rows) {
		if (row.recordedBy === "unit") continue;
		const own = servingOn(row.agentCode, row.date);
		if (own !== undefined) {
			own.logged += 1;
			if (row.funnelStep !== null) own.counts[row.funnelStep] += 1;
		}
		// the borrowed credit: the helper's own *helped* activity, derived from the tag. it is never
		// a client move of theirs, so it counts among their activities and in no funnel column
		const helper = servingOn(row.helpedBy, row.date);
		if (helper !== undefined) helper.logged += 1;
	}
}

/** every seat carrying an agent code, whatever its service dates say */
const unitSeats = (db: Db) =>
	db
		.select({
			agentCode: agent.agentCode,
			name: user.name,
			appointmentDate: agent.appointmentDate,
			terminationDate: serviceEnd,
		})
		.from(user)
		.innerJoin(agent, eq(agent.agentCode, user.agentCode));
