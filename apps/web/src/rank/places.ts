/**
 * how a field of figures is ranked, read the same way wherever a place is drawn: the leaderboard,
 * production by agent and a challenge's standings run off these helpers, ties included, so the
 * screens can never disagree about who holds a place (decisions.md §Points & ranking)
 */

/** a crowned place on whatever the board ranks: gold, silver, bronze */
export type CrownPlace = 1 | 2 | 3;

/** one runner in a field: what a crown is keyed by, and the figure it is ranked on */
export interface Contender {
	id: string;
	value: number;
}

/** the crown marks three places (spec/metrics.md §Production — agent) */
export const isCrowned = (place: number): place is CrownPlace => place <= 3;

/**
 * the place a figure takes in the field, counted as the agents strictly ahead of it: agents level
 * on the figure are all ahead of the same people, so they share a place and the next one skips
 */
export function placeOf(field: readonly number[], value: number): number {
	let ahead = 0;
	for (const other of field) if (other > value) ahead += 1;
	return ahead + 1;
}

/**
 * the crowned places in a field, by id; whoever holds none is absent from the map. a runner on
 * nothing is never crowned: a crown says top of the field, and a field that has written nothing
 * has no top three to name
 */
export function crownedPlaces(
	field: readonly Contender[],
): ReadonlyMap<string, CrownPlace> {
	const figures = field.map((runner) => runner.value);
	const crowned = new Map<string, CrownPlace>();
	for (const { id, value } of field) {
		if (value <= 0) continue;
		const place = placeOf(figures, value);
		if (isCrowned(place)) crowned.set(id, place);
	}
	return crowned;
}
