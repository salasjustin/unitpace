import { type CrownPlace, crownedPlaces, placeOf } from "@/rank/places";

/** one ranked row of an agent table, counted in whatever shape the read counts in */
export interface LoggedRow<C> {
	agentCode: string;
	name: string | null;
	counts: C;
	place: number;
	crown: CrownPlace | null;
	tied: boolean;
	/** the figure the rank read: activities logged life to date */
	rankValue: number;
}

/** one runner in a table ranked on activities logged, counted in whatever shape the read counts in */
export interface LoggedField<C> {
	agentCode: string;
	name: string | null;
	counts: C;
	/** everything they ever logged in service: the figure the ranking reads */
	logged: number;
}

/** the field ranked on activities logged, crowning three and sharing a tie */
export function rankOnLogged<C>(
	field: readonly LoggedField<C>[],
): LoggedRow<C>[] {
	const figures = field.map((agent) => agent.logged);
	const crowns = crownedPlaces(
		field.map((agent) => ({ id: agent.agentCode, value: agent.logged })),
	);
	return field
		.map((agent) => ({
			agentCode: agent.agentCode,
			name: agent.name,
			counts: agent.counts,
			place: placeOf(figures, agent.logged),
			crown: crowns.get(agent.agentCode) ?? null,
			tied: figures.filter((figure) => figure === agent.logged).length > 1,
			rankValue: agent.logged,
		}))
		.sort(
			(a, b) =>
				b.rankValue - a.rankValue || (a.name ?? "").localeCompare(b.name ?? ""),
		);
}
