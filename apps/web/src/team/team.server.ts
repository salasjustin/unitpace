import { eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agent, user } from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import { byName, type TeamMember, type UnitTeam } from "./members";

/** the unit arranged as the team table draws it (spec/product.md §5, Team) */
export async function readUnitTeam(db: Db, today: string): Promise<UnitTeam> {
	const [seats, seatless] = await db.batch([seatRows(db), seatlessRows(db)]);

	// the um heads the unit rather than sitting in it: the table's top level is their directs
	const umSeat = seats.find((seat) => seat.role === "um");
	const manager = umSeat?.agentCode
		? { name: umSeat.name, agentCode: umSeat.agentCode }
		: null;
	const umCode = manager?.agentCode ?? null;

	const byCode = new Map<string, TeamMember>();
	const placements: Placement[] = [];
	for (const seat of seats) {
		if (seat.agentCode === null || seat.agentCode === umCode) continue;
		const member: TeamMember = {
			id: seat.seatId,
			name: seat.name,
			agentCode: seat.agentCode,
			status: seat.status,
			joined: seat.appointmentDate,
			// the table prints this beside *Invite not opened*; a claimed seat has nothing to say
			invitedOn: seat.status === "invited" ? manilaDate(seat.createdAt) : null,
			delistedOn: delistedOn(seat.terminationDate, today),
			inactiveSince: seat.inactiveSince,
			directs: [],
		};
		byCode.set(seat.agentCode, member);
		placements.push({ member, reportsTo: seat.reportsTo });
	}
	for (const row of seatless) {
		const member: TeamMember = {
			id: `agent:${row.agentCode}`,
			// a code the carrier never named reads as the code rather than as an empty cell
			name: row.name ?? row.agentCode,
			agentCode: row.agentCode,
			status: "no_seat",
			joined: row.appointmentDate,
			invitedOn: null,
			delistedOn: delistedOn(row.terminationDate, today),
			inactiveSince: row.inactiveSince,
			directs: [],
		};
		byCode.set(row.agentCode, member);
		placements.push({ member, reportsTo: row.reportsTo });
	}

	// one sort over every member, so each level comes out ordered as the walk below fills it
	placements.sort((a, b) => byName(a.member, b.member));

	// a member whose parent isn't on the table — no edge, or the um's own code — heads the top level
	// rather than disappearing with the edge. every agent row is read, delisted ones included, so the
	// foreign key on reports_to leaves no other code off it
	const children = new Map<string, TeamMember[]>();
	const roots: TeamMember[] = [];
	for (const { member, reportsTo } of placements) {
		if (reportsTo === null || !byCode.has(reportsTo)) {
			roots.push(member);
			continue;
		}
		const siblings = children.get(reportsTo);
		if (siblings) siblings.push(member);
		else children.set(reportsTo, [member]);
	}

	const placed = new Set<TeamMember>();
	const attach = (member: TeamMember): boolean => {
		if (placed.has(member)) return false;
		placed.add(member);
		for (const child of children.get(member.agentCode) ?? []) {
			if (attach(child)) member.directs.push(child);
		}
		return true;
	};

	const directs = roots.filter(attach);
	// ../db/tree.ts refuses a cycle on write; one already stored is reachable from no root, so it
	// would otherwise vanish here — hang it at the top level instead
	const stranded = placements.map((p) => p.member).filter(attach);
	if (stranded.length > 0) {
		directs.push(...stranded);
		directs.sort(byName);
	}

	return { directs, manager };
}

/** a member and the agent code it hangs under, before the tree is walked */
interface Placement {
	member: TeamMember;
	reportsTo: string | null;
}

/** the termination date is the last day in force, so it delists from the day after */
const delistedOn = (terminationDate: string | null, today: string) =>
	terminationDate !== null && terminationDate < today ? terminationDate : null;

/**
 * every seat that carries an agent code, with the tree edge and the service dates its agent row
 * holds. closing a seat sets a status here and a termination date there, so a seat closed from a
 * date still ahead is on the table as *closed* and delisted once that date has passed
 */
const seatRows = (db: Db) =>
	db
		.select({
			seatId: user.id,
			name: user.name,
			agentCode: user.agentCode,
			status: user.status,
			role: user.role,
			appointmentDate: agent.appointmentDate,
			createdAt: user.createdAt,
			reportsTo: agent.reportsTo,
			terminationDate: agent.terminationDate,
			inactiveSince: agent.inactiveSince,
		})
		.from(user)
		.innerJoin(agent, eq(agent.agentCode, user.agentCode));

/**
 * every agent code no seat carries: a code imported from a prism pull, which lands with a name and
 * dates and no user row until the um invites it. delisted on the same test as a seat
 */
const seatlessRows = (db: Db) =>
	db
		.select({
			agentCode: agent.agentCode,
			name: agent.name,
			appointmentDate: agent.appointmentDate,
			reportsTo: agent.reportsTo,
			terminationDate: agent.terminationDate,
			inactiveSince: agent.inactiveSince,
		})
		.from(agent)
		.leftJoin(user, eq(user.agentCode, agent.agentCode))
		// user.id is the seat's primary key, so it reads null only where the join found no seat
		.where(isNull(user.id));
