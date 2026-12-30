import {
	and,
	count,
	desc,
	eq,
	gte,
	isNull,
	lt,
	notExists,
	or,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import { agent, persistencyEntry, user } from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import { monthAfter, monthBefore, monthOf } from "@/lib/manila-month";

/** one agent's line on the update screen's persistency card */
export interface PersistencyLine {
	agentCode: string;
	/** the seat's name, else the carrier's spelling, else the bare code */
	name: string;
	/** percent as pru states it; null where the month has none — *not entered*, never 0% */
	rate: number | null;
}

export interface PersistencyMonth {
	/** manila yyyy-mm */
	month: string;
	/** every agent in force over the month, a to z */
	entries: PersistencyLine[];
	/** the *N of M entered* numerator; `entries.length` is M */
	entered: number;
	/**
	 * the newest edit the month carries, by the seat's own display name and the manila day it
	 * landed on; null on a month nobody has typed
	 */
	lastEdit: { by: string; at: string } | null;
}

/**
 * the month's entries as the admin types them (spec/metrics.md §2): pru's own figure, copied by
 * hand, one rate per agent. a blank line is an agent pru's statement said nothing about yet
 */
export async function readPersistencyMonth(
	db: Db,
	month: string,
): Promise<PersistencyMonth> {
	const [roster, typed, [edit]] = await db.batch([
		rosterRows(db, month),
		entryRows(db, month),
		newestEditRow(db, month),
	]);
	const rates = new Map(typed.map((row) => [row.agentCode, row.rate]));
	const entries = roster
		.map((row) => ({
			agentCode: row.agentCode,
			name: row.name ?? row.agentCode,
			rate: rates.get(row.agentCode) ?? null,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
	return {
		month,
		entries,
		entered: entries.filter((entry) => entry.rate !== null).length,
		lastEdit: edit
			? { by: edit.name ?? edit.seatId, at: manilaDate(edit.at) }
			: null,
	};
}

/**
 * the agents in force over the month with no rate entered for it: the card's M less its N, read
 * as one count, since the um area's beforeLoad asks it on every um navigation
 */
export async function countPersistencyMissing(
	db: Db,
	month: string,
): Promise<number> {
	const [row] = await db
		.select({ missing: count() })
		.from(agent)
		.where(
			and(
				inForceOver(month),
				notExists(
					db
						.select({ agentCode: persistencyEntry.agentCode })
						.from(persistencyEntry)
						.where(
							and(
								eq(persistencyEntry.agentCode, agent.agentCode),
								eq(persistencyEntry.month, month),
							),
						),
				),
			),
		);
	return row?.missing ?? 0;
}

/** one agent's rate as the card submits it; a null rate is a box the admin left or cleared */
export interface PersistencyInput {
	agentCode: string;
	rate: number | null;
}

/**
 * writes the month's card in one batch: a typed rate replaces whatever stood there, and a cleared
 * box takes the row away rather than storing a zero — blank stays blank (spec/product.md §5, Update)
 */
export async function savePersistencyMonth(
	db: Db,
	month: string,
	entries: readonly PersistencyInput[],
	enteredBy: string,
): Promise<void> {
	const enteredAt = new Date();
	const statements: BatchItem<"sqlite">[] = entries.map((entry) =>
		entry.rate === null
			? db
					.delete(persistencyEntry)
					.where(
						and(
							eq(persistencyEntry.agentCode, entry.agentCode),
							eq(persistencyEntry.month, month),
						),
					)
			: db
					.insert(persistencyEntry)
					.values({
						agentCode: entry.agentCode,
						month,
						rate: entry.rate,
						enteredBy,
						enteredAt,
					})
					.onConflictDoUpdate({
						target: [persistencyEntry.agentCode, persistencyEntry.month],
						set: { rate: entry.rate, enteredBy, enteredAt },
					}),
	);
	// drizzle's batch takes a non-empty list, and a card submitted with no lines writes nothing
	const [first, ...rest] = statements;
	if (!first) return;
	await db.batch([first, ...rest]);
}

/** a year of months back, which is as far as a statement is worth chasing */
const PICKABLE_MONTHS = 12;

/**
 * the months the card may be opened on, newest first. pru states a month's persistency only once
 * the month is over, so the month in flight has no figure to type and is not offered.
 */
export function pickableMonths(today: string): [string, ...string[]] {
	let month = monthBefore(monthOf(today));
	const months: [string, ...string[]] = [month];
	while (months.length < PICKABLE_MONTHS) {
		month = monthBefore(month);
		months.push(month);
	}
	return months;
}

const entryRows = (db: Db, month: string) =>
	db
		.select({
			agentCode: persistencyEntry.agentCode,
			rate: persistencyEntry.rate,
		})
		.from(persistencyEntry)
		.where(eq(persistencyEntry.month, month));

/**
 * the newest stamp the month carries, with the seat that left it. left-joined so a name that won't
 * resolve notes the edit under the bare seat id rather than losing it
 */
const newestEditRow = (db: Db, month: string) =>
	db
		.select({
			at: persistencyEntry.enteredAt,
			seatId: persistencyEntry.enteredBy,
			name: user.name,
		})
		.from(persistencyEntry)
		.leftJoin(user, eq(user.id, persistencyEntry.enteredBy))
		.where(eq(persistencyEntry.month, month))
		.orderBy(desc(persistencyEntry.enteredAt))
		.limit(1);

/**
 * an agent whose service overlaps the month — the same window test the activity roster applies
 * to a day, read over the month instead
 */
const inForceOver = (month: string) =>
	and(
		or(
			isNull(agent.appointmentDate),
			lt(agent.appointmentDate, `${monthAfter(month)}-01`),
		),
		or(
			isNull(agent.terminationDate),
			gte(agent.terminationDate, `${month}-01`),
		),
	);

/** every agent in force over the month */
const rosterRows = (db: Db, month: string) =>
	db
		.select({ agentCode: agent.agentCode, name: agentDisplayName })
		.from(agent)
		.leftJoin(user, eq(user.agentCode, agent.agentCode))
		.where(inForceOver(month));
