/**
 * one line on the team table: a seat carrying an agent code, or an imported agent code no seat
 * carries yet
 */
export interface TeamMember {
	/**
	 * a stable row key, and the set member the expand state is held in — the seat id, or
	 * `agent:<code>` for a code with no seat, two id spaces kept apart
	 */
	id: string;
	name: string;
	agentCode: string;
	status: "active" | "invited" | "closed" | "no_seat";
	/** appointment date, manila yyyy-mm-dd; null where none is recorded */
	joined: string | null;
	/** manila yyyy-mm-dd, only on a seat whose invite is unopened */
	invitedOn: string | null;
	/**
	 * the termination date, manila yyyy-mm-dd, once it has passed: off active counts, still in the
	 * tree. null while in force, a seat closed from a date still ahead included
	 */
	delistedOn: string | null;
	/**
	 * the manila yyyy-mm-dd the um tagged them inactive: off active counts from that day like a
	 * delisted agent, but still coded at the carrier and still able to sign in. null while active
	 */
	inactiveSince: string | null;
	/** the people under this one, already ordered */
	directs: TeamMember[];
}

export interface UnitTeam {
	/** the um's own directs; everyone below them hangs off the rows */
	directs: TeamMember[];
	/** who the table hangs under — off the table itself; null where no seat carries the um role */
	manager: { name: string; agentCode: string } | null;
}

/** every member of the unit, depth first — which is the a-to-z order each level arrives in */
export function everyMember(members: TeamMember[]): TeamMember[] {
	return members.flatMap((member) => [member, ...everyMember(member.directs)]);
}

/** the line carrying this agent code, however deep; null where the table has none */
export function findMember(
	members: TeamMember[],
	agentCode: string,
): TeamMember | null {
	for (const member of members) {
		if (member.agentCode === agentCode) return member;
		const below = findMember(member.directs, agentCode);
		if (below) return below;
	}
	return null;
}

/** tagged inactive and not yet delisted: the Inactive list's members. a delisted agent is only delisted */
export const isInactive = (member: TeamMember): boolean =>
	member.inactiveSince !== null && member.delistedOn === null;

/** counted in the active team: neither delisted nor inactive */
export const isActive = (member: TeamMember): boolean =>
	member.delistedOn === null && member.inactiveSince === null;

/**
 * the tree the team table draws: inactive agents always out, delisted ones only while *Show
 * delisted* is off, which is its default
 */
export function drawnTree(
	members: TeamMember[],
	{ showDelisted = false }: { showDelisted?: boolean } = {},
): TeamMember[] {
	const active = withoutInactive(members);
	return showDelisted ? active : delistedHidden(active);
}

/**
 * who an agent hangs under on the table as it draws them, past any inactive or hidden delisted
 * upline: the member above them, or the um at the top level; null where the unit has no um and
 * the agent sits at the top
 */
export function parentOf(
	team: UnitTeam,
	agentCode: string,
	view: { showDelisted?: boolean } = {},
): { name: string } | null {
	for (const member of everyMember(drawnTree(team.directs, view))) {
		if (member.directs.some((direct) => direct.agentCode === agentCode)) {
			return { name: member.name };
		}
	}
	return team.manager ? { name: team.manager.name } : null;
}

/** everyone active beneath a member, at every level — the *Manpower* figure */
export const countBelow = (member: TeamMember): number =>
	member.directs.reduce(
		(below, direct) => below + (isActive(direct) ? 1 : 0) + countBelow(direct),
		0,
	);

/** one level's order: a to z */
export const byName = (a: TeamMember, b: TeamMember) =>
	a.name.localeCompare(b.name);

/**
 * the tree as active counts read it: every delisted or inactive member taken out and their own
 * directs handed up to the level they sat at, each level re-sorted a to z
 */
export const inForce = (members: TeamMember[]): TeamMember[] =>
	members
		.flatMap((member) =>
			isActive(member)
				? [{ ...member, directs: inForce(member.directs) }]
				: inForce(member.directs),
		)
		.sort(byName);

/**
 * the tree with delisted agents kept where they sit and inactive ones taken out, their directs
 * handed up to their own upline's level. an inactive agent's own page still reads from the tree
 * that keeps them, so only the screens that count the team use this one
 */
export function withoutInactive(members: TeamMember[]): TeamMember[] {
	const kept = members.flatMap((member) =>
		isInactive(member)
			? withoutInactive(member.directs)
			: [{ ...member, directs: withoutInactive(member.directs) }],
	);
	// a level keeps the order it arrived in; only one that took in an inactive agent's directs is
	// re-sorted, so they fall into place among their new siblings a to z
	return members.some(isInactive) ? kept.sort(byName) : kept;
}

/** the tree as the agent's own page reads it: delisted agents out, inactive ones left in place */
export const notDelisted = (members: TeamMember[]): TeamMember[] =>
	members
		.flatMap((member) =>
			member.delistedOn === null
				? [{ ...member, directs: notDelisted(member.directs) }]
				: notDelisted(member.directs),
		)
		.sort(byName);

/**
 * the Inactive list: every inactive agent at any depth, newest tag first, then a to z. a delisted
 * agent who was also tagged is delisted only, so is not here
 */
export const inactiveList = (members: TeamMember[]): TeamMember[] =>
	everyMember(members)
		.filter(isInactive)
		.map((member) => ({ ...member, directs: [] }))
		.sort(
			(a, b) =>
				(b.inactiveSince ?? "").localeCompare(a.inactiveSince ?? "") ||
				byName(a, b),
		);

/** the Team table's two sortable columns */
export type TeamSortKey = "joined" | "manpower";
export type TeamSortDirection = "asc" | "desc";

export interface TeamSortState {
	key: TeamSortKey;
	direction: TeamSortDirection;
}

/** a heading pressed: its column ascending, then descending, then back to the default order */
export function nextSort(
	current: TeamSortState | null,
	pressed: TeamSortKey,
): TeamSortState | null {
	if (current?.key !== pressed) return { key: pressed, direction: "asc" };
	return current.direction === "asc"
		? { key: pressed, direction: "desc" }
		: null;
}

/**
 * every level sorted among its own siblings on one column, then by name so ties keep the default
 * order. a member with no joined date is last in either direction
 */
export function sortedTree(
	members: TeamMember[],
	key: TeamSortKey,
	direction: TeamSortDirection,
): TeamMember[] {
	const sign = direction === "asc" ? 1 : -1;
	const compare = (a: TeamMember, b: TeamMember) => {
		if (key === "joined") {
			if (a.joined === null && b.joined === null) return byName(a, b);
			if (a.joined === null) return 1;
			if (b.joined === null) return -1;
			return sign * a.joined.localeCompare(b.joined) || byName(a, b);
		}
		return sign * (countBelow(a) - countBelow(b)) || byName(a, b);
	};
	return members
		.map((member) => ({
			...member,
			directs: sortedTree(member.directs, key, direction),
		}))
		.sort(compare);
}

/**
 * the tree as the team screen draws it with delisted agents hidden: every delisted member taken
 * out and their in-force recruits, subtrees and all, placed under the um at the top level, however
 * deep they sat. only the top level is re-sorted; active counts read `inForce` instead
 */
export function delistedHidden(members: TeamMember[]): TeamMember[] {
	const lifted: TeamMember[] = [];
	const keep = (level: TeamMember[]): TeamMember[] =>
		level.flatMap((member) => {
			if (member.delistedOn === null)
				return [{ ...member, directs: keep(member.directs) }];
			lifted.push(...keep(member.directs));
			return [];
		});
	return [...keep(members), ...lifted].sort(byName);
}
