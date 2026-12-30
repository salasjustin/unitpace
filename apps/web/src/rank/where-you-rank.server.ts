import type { CountingSeat } from "@/auth/seat";
import { toCentavo } from "@/carrier/money";
import {
	agentTotals,
	type DateSpan,
	periodOf,
	rollingYear,
} from "@/carrier/performance.server";
import type { Db } from "@/db/client";
import { rosterRows } from "@/home/unit-activity.server";
import { type CrownPlace, crownedPlaces, placeOf } from "./places";
import { type RankField, readRankField } from "./rank-field.server";

/** what a place is read against, and what the place above is ahead by */
export interface RankReading {
	/**
	 * 1 is first. agents level on the figure share a place and the next place skips it — two
	 * agents level are both third and the next is fifth (decisions.md §Points & ranking)
	 */
	place: number;
	/**
	 * how far ahead the place above is, in this reading's own unit. null at first place, which has
	 * no place above it: there is no distance to draw, not a distance of zero
	 */
	behind: number | null;
	/**
	 * which place that distance is to, null wherever `behind` is. the nearest place actually held
	 * above this one, which is not `place` less one: where two agents share second, the agent at
	 * fourth is chasing second and third is held by nobody
	 */
	behindPlace: number | null;
}

/** the rank that counts: the carrier's own issued figures over the field's period */
export interface ProductionRank extends RankReading {
	/** what this agent wrote themselves over the period, never their downline's work */
	api: number;
	/** their case credit over the same window */
	cases: number;
}

/** one agent's own standing in the unit (spec/product.md §3, Production) */
export interface WhereYouRank {
	/** the manila dates the place covers; the crown keeps its own trailing twelve months */
	period: DateSpan;
	/** how many agents are ranked: every seat carrying an agent code, the um included */
	fieldSize: number;
	/** null where the period's field does not carry this agent: no reading, never a place past its size */
	production: ProductionRank | null;
	/**
	 * which of the three crowned places this agent holds over the trailing twelve months, among the
	 * seats in force on `today`; null where they hold none. read even where `production` is null
	 */
	crown: CrownPlace | null;
	/** the day the carrier's figures were pulled, manila yyyy-mm-dd; null before any import */
	asOf: string | null;
}

/** the signed-in seat's own standing; null for a seat carrying no agent code, which is ranked nowhere */
export async function readWhereYouRankAs(
	db: Db,
	seat: CountingSeat,
	today: string,
	field?: RankField,
): Promise<WhereYouRank | null> {
	return seat.agentCode === null
		? null
		: readWhereYouRank(db, seat.agentCode, today, field);
}

/**
 * where one agent stands in their unit on the carrier's issued figures (spec/metrics.md §Production
 * — agent): placed over `held`'s period, where the caller has already read the field, else over the
 * month to date. the crown is the trailing twelve months from `today` among the seats in force on
 * it, whatever the period
 */
export async function readWhereYouRank(
	db: Db,
	agentCode: string,
	today: string,
	held?: RankField,
): Promise<WhereYouRank> {
	// the field the rank runs over: one row per seat carrying an agent code, the um among them
	const [field, [rolled, seated]] = await Promise.all([
		held ?? readRankField(db, periodOf({ scope: "month", date: today })),
		db.batch([
			agentTotals(db, rollingYear(today)),
			rosterRows(db, { start: today, end: today }),
		]),
	]);
	const own = field.seats.find((seat) => seat.agentCode === agentCode);
	const standing = {
		period: field.period,
		fieldSize: field.seats.length,
		crown: crownedPlace(seated, rolled, agentCode),
		asOf: field.asOf,
	};
	// a seat the period's field dropped — a termination dated into a month they still sign into — is
	// ranked against nothing. a zero synthesised here would be placed last in a field that does not
	// hold it, and the place would read one past the field's own size
	if (own === undefined) return { ...standing, production: null };

	return {
		...standing,
		production: {
			...placeIn(
				field.seats.map((seat) => seat.api),
				own.api,
			),
			api: own.api,
			cases: own.cases,
		},
	};
}

/**
 * the crowned place this agent holds over the trailing twelve months, or null: placed against the
 * seats in force on `today` whatever the period, so a leaver takes no crown from anyone
 */
function crownedPlace(
	seated: readonly { agentCode: string | null }[],
	rolled: readonly { agentCode: string; api: number }[],
	agentCode: string,
): CrownPlace | null {
	const rollingApi = new Map(
		rolled.map((row) => [row.agentCode, toCentavo(row.api)]),
	);
	const contenders = [];
	for (const seat of seated) {
		// the inner join already dropped these; this narrows the nullable column
		if (seat.agentCode === null) continue;
		contenders.push({
			id: seat.agentCode,
			value: rollingApi.get(seat.agentCode) ?? 0,
		});
	}
	return crownedPlaces(contenders).get(agentCode) ?? null;
}

/** the whole reading a figure takes in the field: its place, and the place it is chasing */
function placeIn(field: readonly number[], value: number): RankReading {
	const place = placeOf(field, value);
	let nearest: number | null = null;
	for (const other of field) {
		if (other <= value) continue;
		if (nearest === null || other < nearest) nearest = other;
	}
	// the place above is read off its own figure, so a shared place is the one named, not the
	// skipped place under it
	return nearest === null
		? { place, behind: null, behindPlace: null }
		: {
				place,
				// both figures are settled at the centavo; the subtraction between them leaves dust
				behind: toCentavo(nearest - value),
				behindPlace: placeOf(field, nearest),
			};
}
