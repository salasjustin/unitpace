import type { CountingSeat } from "@/auth/seat";
import { toCentavo } from "@/carrier/money";
import type { Bounds, DateSpan, Figures } from "@/carrier/performance.server";
import type { Db } from "@/db/client";
import { type CrownPlace, crownedPlaces, placeOf } from "./places";
import {
	type FieldSeat,
	type RankField,
	readRankField,
} from "./rank-field.server";

/** what every row on a board draws, whatever figure that board ranks on */
export interface BoardRow {
	/** the seat's id: a react key, never drawn — the board dropped the agent code column */
	id: string;
	name: string;
	place: number;
	/** the place is held by more than one agent, so the board marks it shared */
	sharedPlace: boolean;
	/** which of the three crowned places this row holds on this board's own period, null for none */
	crown: CrownPlace | null;
	/** the viewer's own row: a row in the field like any other, never an object beside it */
	isViewer: boolean;
	/** the unit manager's row; they are ranked in the field like everyone else */
	isUnitManager: boolean;
}

/** the carrier's own issued figures over the period: the rank that counts */
export interface ProductionBoardRow extends BoardRow {
	/** what this agent wrote themselves over the period, never their downline's work */
	api: number;
	cases: number;
}

/** the issued-sales board over a period of manila dates */
export interface Leaderboard {
	/** the manila dates the board covers */
	period: DateSpan;
	production: ProductionBoardRow[];
	/**
	 * the board's own rows summed, as the canvas draws the unit total: the denominator of each row's
	 * share. it can read below the um's headline, which also counts codes with no seat
	 */
	total: Figures;
	/** the day the carrier's figures were pulled, manila yyyy-mm-dd; null before any import */
	asOf: string | null;
	/** the days a custom span may be picked from; null before any import */
	bounds: Bounds | null;
}

/**
 * the unit's board as the agents on it read it: production on the carrier's issued figures.
 * `field` is the period's `readRankField`, where the caller has already read it
 */
export async function readLeaderboard(
	db: Db,
	viewer: CountingSeat,
	period: DateSpan,
	field?: RankField,
): Promise<Leaderboard> {
	field ??= await readRankField(db, period);
	const production = boardOf(field.seats, apiOf, viewer, (seat) => ({
		api: seat.api,
		cases: seat.cases,
	}));
	return {
		period: field.period,
		production,
		total: totalOf(production),
		asOf: field.asOf,
		bounds: field.bounds,
	};
}

function totalOf(rows: readonly Figures[]): Figures {
	let api = 0;
	let cases = 0;
	for (const row of rows) {
		api += row.api;
		cases += row.cases;
	}
	// every row is settled at the centavo; the sum between them leaves dust
	return { api: toCentavo(api), cases };
}

const apiOf = (seat: FieldSeat) => seat.api;

/** one board: the whole field read against one of its figures, best first */
function boardOf<Figure>(
	seats: readonly FieldSeat[],
	figureOf: (seat: FieldSeat) => number,
	viewer: CountingSeat,
	drawn: (seat: FieldSeat) => Figure,
): (BoardRow & Figure)[] {
	const figures = seats.map(figureOf);
	const level = sharedFigures(figures);
	const crowns = crownedPlaces(
		seats.map((seat) => ({ id: seat.seatId, value: figureOf(seat) })),
	);
	return seats
		.map((seat) => ({
			id: seat.seatId,
			name: seat.name,
			place: placeOf(figures, figureOf(seat)),
			sharedPlace: level.has(figureOf(seat)),
			crown: crowns.get(seat.seatId) ?? null,
			isViewer: seat.agentCode === viewer.agentCode,
			isUnitManager: seat.role === "um",
			...drawn(seat),
		}))
		.sort(byPlace);
}

/** best place first; agents sharing a place are drawn a to z, as the um's own tables draw them */
const byPlace = (a: BoardRow, b: BoardRow) =>
	a.place - b.place || a.name.localeCompare(b.name);

/**
 * the figures more than one agent holds. a place is shared wherever its own figure is, which is
 * what a three-way tie needs: comparing a sorted row against its neighbour marks only two of them
 */
function sharedFigures(figures: readonly number[]): ReadonlySet<number> {
	const seen = new Set<number>();
	const shared = new Set<number>();
	for (const figure of figures) {
		if (seen.has(figure)) shared.add(figure);
		seen.add(figure);
	}
	return shared;
}
