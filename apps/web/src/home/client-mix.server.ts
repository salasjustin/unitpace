import { and, eq, gte, lte, sql } from "drizzle-orm";
import { notSuperseded } from "@/activity/activity.server";
import type { Db } from "@/db/client";
import { activity, type ClientWarmth, client, occupation } from "@/db/schema";
import type { DateSpan } from "@/home/unit-activity.server";

/** one side of *Cold or warm*: the clients who arrived that way and entered the funnel, and how many of them closed */
export interface WarmthRow {
	warmth: ClientWarmth;
	clients: number;
	closed: number;
	/** closed over clients, percent; null where nobody arrived that way */
	closeRate: number | null;
}

/** one row of *By occupation*: the word the client's record reads, and counts. never an alias */
export interface OccupationRow {
	/** from the unit's list or typed under *Other*; null where the agent skipped it */
	occupation: string | null;
	clients: number;
	closed: number;
}

export interface ClientMix {
	/** warm first, as the board reads it; both sides present whether or not anyone arrived that way */
	warmth: WarmthRow[];
	/** clients in the funnel whose agent recorded no warmth: the rates above are over the rest */
	noWarmth: number;
	/** most clients first, then by the word; the unrecorded occupation last */
	occupations: OccupationRow[];
}

/** the board's order: warm leads */
const WARMTHS = ["warm", "cold"] as const satisfies readonly ClientWarmth[];

/**
 * what the unit learns from its clients, for the Sales tab's *Cold or warm* and *By occupation*
 * (plan/activity-record/brief.md §Clients and the sales funnel: the um reads what is derived —
 * counts, rates, occupations — and never an alias).
 *
 * alias-free by construction rather than by a filter: the one read below selects a warmth, an
 * occupation word and a reached-closed flag, and no column that reaches the person behind them —
 * not the client's id, not the agent's code. read over `span`: only the steps logged inside it count;
 * with `agentCode`, only that agent's clients — the code narrows the read, and is never selected
 */
export async function readClientMix(
	db: Db,
	span: DateSpan,
	agentCode?: string,
): Promise<ClientMix> {
	const rows = await clientsReached(db, span, agentCode);
	const byWarmth = new Map(
		WARMTHS.map((warmth) => [warmth, { clients: 0, closed: 0 }]),
	);
	const byOccupation = new Map<string | null, OccupationRow>();
	let noWarmth = 0;
	for (const row of rows) {
		const closed = row.closed === 1;
		const warmth = row.warmth === null ? undefined : byWarmth.get(row.warmth);
		if (warmth === undefined) noWarmth += 1;
		else {
			warmth.clients += 1;
			if (closed) warmth.closed += 1;
		}
		const job = byOccupation.get(row.occupation) ?? {
			occupation: row.occupation,
			clients: 0,
			closed: 0,
		};
		job.clients += 1;
		if (closed) job.closed += 1;
		byOccupation.set(row.occupation, job);
	}
	return {
		warmth: WARMTHS.map((warmth) => {
			const { clients, closed } = byWarmth.get(warmth) ?? {
				clients: 0,
				closed: 0,
			};
			// no client arrived that way, so there is no rate to read — which is not nought percent
			return {
				warmth,
				clients,
				closed,
				closeRate: clients === 0 ? null : (closed / clients) * 100,
			};
		}),
		noWarmth,
		occupations: [...byOccupation.values()].sort(byClientsThenWord),
	};
}

/** the unrecorded occupation is no job, so it sorts last however many clients carry it */
function byClientsThenWord(a: OccupationRow, b: OccupationRow): number {
	if (a.occupation === null || b.occupation === null) {
		return (a.occupation === null ? 1 : 0) - (b.occupation === null ? 1 : 0);
	}
	return b.clients - a.clients || a.occupation.localeCompare(b.occupation);
}

/**
 * every client with a step logged inside the span, one row each: how they arrived, the occupation
 * word their record reads, and whether they reached *closed* inside it. a submitted client has
 * closed — the steps are a path and the furthest one reached is where they stand (`clientStatus`),
 * whatever order they were logged in.
 *
 * the join is inner, so a client with a meeting booked and no step behind them is no part of either
 * card: scheduling is no stage and moves no um figure (ticket t5). it is also the one thing an agent
 * could add to the unit's totals without recording anything that happened
 */
const clientsReached = (db: Db, span: DateSpan, agentCode?: string) =>
	db
		.select({
			warmth: client.warmth,
			// the agent's own word wins, and a list job the um has since dropped reads as no job
			occupation: sql<
				string | null
			>`coalesce(${client.occupationOther}, ${occupation.name})`,
			closed:
				sql<number>`max(case when ${activity.funnelStep} in ('closed', 'submitted') then 1 else 0 end)`.mapWith(
					Number,
				),
		})
		.from(client)
		.leftJoin(occupation, eq(occupation.id, client.occupationId))
		// the current view, as every read of a client's moves is: a corrected or removed step is gone
		.innerJoin(
			activity,
			and(
				eq(activity.clientId, client.id),
				eq(activity.removal, false),
				notSuperseded(db),
				gte(activity.activityDate, span.start),
				lte(activity.activityDate, span.end),
			),
		)
		.where(
			agentCode === undefined ? undefined : eq(client.agentCode, agentCode),
		)
		.groupBy(client.id);
