import { eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
	type JoinableChallenge,
	type RunningChallenge,
	readJoinableChallenges,
	readRunningChallenges,
} from "@/challenge/running-challenges.server";
import { isMet } from "@/components/challenge/format";
import type { Db } from "@/db/client";
import { account, agent, user } from "@/db/schema";
import { wouldCycle } from "@/db/tree";
import { manilaDate } from "@/lib/manila-day";
import { placeOf } from "@/rank/places";
import {
	countBelow,
	findMember,
	notDelisted,
	type TeamMember,
} from "./members";
import { readUnitTeam } from "./team.server";

/** how an active seat reaches its account */
export type SignsInWith = "google" | "email";

/** what the unit's table knows about an agent code, seat or not: the line and its place in the tree */
export interface RosterLine {
	/** the agent and their own line, exactly as the team table draws one */
	member: TeamMember;
	/** who they report to, or null at the top of the unit */
	reportsTo: { agentCode: string; name: string } | null;
	/** everyone beneath them, however deep — the *Manpower* figure */
	downline: number;
}

/** a running challenge the agent is in, as the um reads their standing in it */
export interface AgentChallenge {
	id: string;
	title: string;
	/** yyyy-mm-dd */
	endsOn: string;
	points: number;
	/** 1-based, in a field of `of` members; level points share a place */
	place: number;
	of: number;
	/** the goal's points, or null for a challenge with none */
	goal: number | null;
	/** null exactly when `goal` is */
	met: boolean | null;
}

export interface AgentDetail extends RosterLine {
	/** the sign-in card's data; a seat always has an email */
	signIn:
		| { status: "active"; email: string; signsInWith: SignsInWith }
		| { status: "invited"; email: string; invitedOn: string; unsent: boolean }
		| { status: "closed"; email: string };
}

/** a seat's challenges: the ones it is in and the ones it could join */
export interface SeatChallenges {
	/** running challenges the agent is in, soonest to end first */
	challenges: AgentChallenge[];
	/** challenges still to end that the agent is not in, running before upcoming */
	joinable: JoinableChallenge[];
}

/** a seated agent, a code the roster carries with nobody on it, or no such code in the unit */
export type AgentDetailResult =
	| ({ kind: "seat" } & AgentDetail & SeatChallenges)
	| ({ kind: "no_seat" } & RosterLine)
	| null;

/**
 * one agent's detail screen (spec/product.md §5, Agent detail). null for a code with no line on
 * the team table at all — one nothing in the unit carries, the um, who heads the unit rather than
 * sitting in it, and a seat or roster code whose termination date has passed. the line is read
 * with every delisted agent out of it, so none is among its directs or its downline
 */
export async function readAgentDetail(
	db: Db,
	agentCode: string,
	today: string,
): Promise<AgentDetailResult> {
	const [[seat], accounts] = await db.batch([
		seatRow(db, agentCode),
		accountRows(db, agentCode),
	]);
	if (!seat) return readRosterOnly(db, agentCode, today);

	const [team, running, joinable] = await Promise.all([
		readUnitTeam(db, today),
		readRunningChallenges(db, agentCode, today),
		readJoinableChallenges(db, agentCode, today),
	]);
	const member = findMember(notDelisted(team.directs), agentCode);
	if (!member) return null;

	return {
		kind: "seat",
		member,
		reportsTo: seat.uplineCode
			? { agentCode: seat.uplineCode, name: seat.uplineName ?? seat.uplineCode }
			: null,
		downline: countBelow(member),
		challenges: running.flatMap((entry) => standingIn(entry, agentCode)),
		// addChallengeMember refuses an inactive agent, so nothing is offered to join
		joinable: member.inactiveSince === null ? joinable : [],
		signIn: signInOf(seat, accounts),
	};
}

/** the agent's line in one challenge, ranked as the agent's own Home ranks the field */
function standingIn(
	running: RunningChallenge,
	agentCode: string,
): AgentChallenge[] {
	const you = running.members.find((member) => member.agentCode === agentCode);
	// the membership was dropped between the challenge read and its scoring
	if (!you) return [];
	const field = running.members.map((member) => member.points);
	const goal = running.goal?.points ?? null;
	return [
		{
			id: running.id,
			title: running.title,
			endsOn: running.endDate,
			points: you.points,
			place: placeOf(field, you.points),
			of: field.length,
			goal,
			met: running.goal ? isMet(you.points, running.goal) : null,
		},
	];
}

/**
 * a code the carrier's roster carries and no seat does: on Pru's list, never invited. nothing a
 * seat answers is on it — no challenges, no sign-in — so none is read to fill one
 */
async function readRosterOnly(
	db: Db,
	agentCode: string,
	today: string,
): Promise<AgentDetailResult> {
	const [team, [upline]] = await Promise.all([
		readUnitTeam(db, today),
		uplineRow(db, agentCode),
	]);
	const member = findMember(notDelisted(team.directs), agentCode);
	// ./team.server.ts decides which codes are on the roster with no seat; no such code, or a
	// delisted one, is not one of them
	if (member?.status !== "no_seat") return null;

	return {
		kind: "no_seat",
		member,
		reportsTo: upline?.uplineCode
			? { agentCode: upline.uplineCode, name: upline.uplineName }
			: null,
		downline: countBelow(member),
	};
}

/** the edge the um sets by hand; reportsTo null puts the seat at the top of the unit */
export interface AgentMove {
	agentCode: string;
	reportsTo: string | null;
}

export type MoveAgentResult =
	| ({ ok: true } & AgentMove)
	| {
			ok: false;
			reason: "unknown_agent" | "unknown_upline" | "self" | "cycle";
	  };

/** points an agent at a new upline (spec/domain.md §4, Tree, leaders, promotion) */
export async function moveAgent(
	db: Db,
	move: AgentMove,
): Promise<MoveAgentResult> {
	if (move.reportsTo === move.agentCode) return { ok: false, reason: "self" };
	const rows = await db
		.select({ agentCode: agent.agentCode, reportsTo: agent.reportsTo })
		.from(agent);
	const edges = new Map(rows.map((row) => [row.agentCode, row.reportsTo]));
	if (!edges.has(move.agentCode)) return { ok: false, reason: "unknown_agent" };
	if (move.reportsTo !== null && !edges.has(move.reportsTo)) {
		return { ok: false, reason: "unknown_upline" };
	}
	if (wouldCycle(edges, move.agentCode, move.reportsTo)) {
		return { ok: false, reason: "cycle" };
	}
	await db
		.update(agent)
		.set({ reportsTo: move.reportsTo })
		.where(eq(agent.agentCode, move.agentCode));
	return { ok: true, ...move };
}

type SeatRow = Awaited<ReturnType<typeof seatRow>>[number];
type AccountRow = Awaited<ReturnType<typeof accountRows>>[number];

function signInOf(
	seat: SeatRow,
	accounts: AccountRow[],
): AgentDetail["signIn"] {
	if (seat.status === "invited") {
		return {
			status: "invited",
			email: seat.email,
			invitedOn: manilaDate(seat.createdAt),
			// no column records a failed send; only the invite that just failed knows, and it tells the screen
			unsent: false,
		};
	}
	if (seat.status === "closed") return { status: "closed", email: seat.email };
	return {
		status: "active",
		email: seat.email,
		signsInWith: signsInWith(accounts),
	};
}

// a provider account reaches a seat only through linkSocial (auth/seat-claim.ts); the emailed
// link or code leaves no account row, so a seat with none signs in that way — and so does a seat
// whose only row names a provider we no longer offer, facebook on a database seeded before it went
const LINKED_PROVIDER: Record<string, SignsInWith | undefined> = {
	google: "google",
};

/** the provider linked most recently; the um sees one method, and that is the live one */
function signsInWith(accounts: AccountRow[]): SignsInWith {
	let newest: { provider: SignsInWith; linkedAt: Date } | undefined;
	for (const row of accounts) {
		const provider = LINKED_PROVIDER[row.providerId];
		if (!provider) continue;
		if (!newest || row.createdAt > newest.linkedAt) {
			newest = { provider, linkedAt: row.createdAt };
		}
	}
	return newest?.provider ?? "email";
}

/** the seat, its tree edge, and the name on the other end of that edge */
function seatRow(db: Db, agentCode: string) {
	const upline = alias(user, "upline");
	return db
		.select({
			email: user.email,
			status: user.status,
			createdAt: user.createdAt,
			uplineCode: agent.reportsTo,
			uplineName: upline.name,
		})
		.from(user)
		.innerJoin(agent, eq(agent.agentCode, user.agentCode))
		.leftJoin(upline, eq(upline.agentCode, agent.reportsTo))
		.where(eq(user.agentCode, agentCode))
		.limit(1);
}

/**
 * the roster edge above a code, and the best name for the other end of it. an upline the carrier
 * named and nobody claimed has no seat to read a name off, and the team table draws it by the
 * roster's name, so this read does too
 */
function uplineRow(db: Db, agentCode: string) {
	const uplineSeat = alias(user, "upline_seat");
	const uplineAgent = alias(agent, "upline_agent");
	return db
		.select({
			uplineCode: agent.reportsTo,
			uplineName: sql<string>`coalesce(${uplineSeat.name}, ${uplineAgent.name}, ${agent.reportsTo})`,
		})
		.from(agent)
		.leftJoin(uplineSeat, eq(uplineSeat.agentCode, agent.reportsTo))
		.leftJoin(uplineAgent, eq(uplineAgent.agentCode, agent.reportsTo))
		.where(eq(agent.agentCode, agentCode))
		.limit(1);
}

const accountRows = (db: Db, agentCode: string) =>
	db
		.select({ providerId: account.providerId, createdAt: account.createdAt })
		.from(account)
		.innerJoin(user, eq(user.id, account.userId))
		.where(eq(user.agentCode, agentCode));
