import { type CrownPlace, crownedPlaces, placeOf } from "@/rank/places";

export interface MemberStanding {
	agentCode: string;
	name: string | null;
	points: number;
	/** agents level on points share a place, and the next place skips */
	place: number;
	/** places 1–3 on more than nothing; null otherwise */
	crown: CrownPlace | null;
	/** for screen readers only: the screens print no tie */
	tied: boolean;
}

export interface Standings {
	/** points first, then name */
	members: MemberStanding[];
	total: number;
}

/** a challenge's field ranked from each member's points */
export function standingsOf(
	scored: readonly { agentCode: string; name: string | null; points: number }[],
): Standings {
	const field = scored.map((m) => m.points);
	const crowns = crownedPlaces(
		scored.map((m) => ({ id: m.agentCode, value: m.points })),
	);
	const members = scored
		.map((m) => ({
			agentCode: m.agentCode,
			name: m.name,
			points: m.points,
			place: placeOf(field, m.points),
			crown: crowns.get(m.agentCode) ?? null,
			tied: field.filter((p) => p === m.points).length > 1,
		}))
		.sort(
			(a, b) =>
				b.points - a.points || (a.name ?? "").localeCompare(b.name ?? ""),
		);
	const total = field.reduce((sum, p) => sum + p, 0);
	return { members, total };
}
