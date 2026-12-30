import { toCentavo } from "@/carrier/money";
import {
	agentTotals,
	type Bounds,
	boundsOf,
	type DateSpan,
	type Figures,
	newestPullOver,
	type PullRow,
	pullRows,
} from "@/carrier/performance.server";
import type { Db } from "@/db/client";
import type { SeatRole } from "@/db/schema";
import { rosterRows } from "@/home/unit-activity.server";

/** one seat in the period's field, carrying the issued figures it is ranked on */
export interface FieldSeat {
	/** the seat's own id: the stable key a board draws its rows by */
	seatId: string;
	agentCode: string;
	name: string;
	role: SeatRole;
	/** what this agent wrote themselves over the period, never their downline's work */
	api: number;
	/** their case credit over the same window */
	cases: number;
}

/** the period's whole field, read once: the unit's board runs off it */
export interface RankField {
	/** the manila dates every figure below covers */
	period: DateSpan;
	/** one row per seat carrying an agent code, the um among them, in roster order */
	seats: FieldSeat[];
	/** the day the carrier's figures were pulled, manila yyyy-mm-dd; null before any import */
	asOf: string | null;
	/** the days a custom span may be picked from; null before any import */
	bounds: Bounds | null;
	/** every stored nap pull, read in the field's own batch for a read beside it that needs them */
	pulls: readonly PullRow[];
}

/**
 * the field the ranking reads: every seat carrying an agent code whose service overlaps the period,
 * with what it issued over the period on the carrier's own figures
 */
export async function readRankField(
	db: Db,
	period: DateSpan,
): Promise<RankField> {
	const [totals, seats, pulls] = await db.batch([
		agentTotals(db, period),
		rosterRows(db, period),
		pullRows(db),
	]);

	const produced = new Map<string, Figures>(
		totals.map((row) => [
			row.agentCode,
			{ api: toCentavo(row.api), cases: row.cases },
		]),
	);
	const field: FieldSeat[] = [];
	for (const seat of seats) {
		// the inner join already dropped these, a recruit carrying no code either; this narrows the columns
		if (seat.agentCode === null || seat.role === "recruit") continue;
		const figures = produced.get(seat.agentCode) ?? NOTHING_PRODUCED;
		field.push({
			seatId: seat.seatId,
			agentCode: seat.agentCode,
			name: seat.name,
			role: seat.role,
			api: figures.api,
			cases: figures.cases,
		});
	}

	return {
		period,
		seats: field,
		asOf: newestPullOver(pulls, period),
		bounds: boundsOf(pulls),
		pulls,
	};
}

/** an agent who has written nothing is ranked on nothing — a real zero, not a missing figure */
const NOTHING_PRODUCED: Figures = { api: 0, cases: 0 };
