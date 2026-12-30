import { and, asc, eq, gte, inArray, lte, notInArray } from "drizzle-orm";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import { agent, challenge, challengeMember, user } from "@/db/schema";
import { type ChallengeSummary, summaryOf } from "./compose-challenge.server";
import { scoreChallenge } from "./score-challenge.server";

export interface RunningMember {
	agentCode: string;
	/** the seat's name, else the carrier's spelling; null while neither names the code */
	name: string | null;
	points: number;
}

export type RunningChallenge = ChallengeSummary & {
	/** in agent-code order, every member of the challenge and not only the one asking */
	members: RunningMember[];
};

/**
 * the challenges running on `today` (yyyy-mm-dd, both ends inclusive) that the agent is a member
 * of, soonest to end first, each with its whole field scored as `scoreChallenge` reads it
 */
export async function readRunningChallenges(
	db: Db,
	agentCode: string,
	today: string,
): Promise<RunningChallenge[]> {
	const joined = db
		.select({ challengeId: challengeMember.challengeId })
		.from(challengeMember)
		.where(eq(challengeMember.agentCode, agentCode));
	const running = await db
		.select()
		.from(challenge)
		.where(
			and(
				lte(challenge.startDate, today),
				gte(challenge.endDate, today),
				inArray(challenge.id, joined),
			),
		)
		.orderBy(asc(challenge.endDate), asc(challenge.title), asc(challenge.id));
	if (running.length === 0) return [];

	const ids = running.map(({ id }) => id);
	const [named, scores] = await Promise.all([
		db
			.select({ agentCode: agent.agentCode, name: agentDisplayName })
			.from(agent)
			.leftJoin(user, eq(user.agentCode, agent.agentCode))
			.where(
				inArray(
					agent.agentCode,
					db
						.select({ agentCode: challengeMember.agentCode })
						.from(challengeMember)
						.where(inArray(challengeMember.challengeId, ids)),
				),
			),
		Promise.all(ids.map((id) => scoreChallenge(db, id))),
	]);
	const names = new Map(named.map(({ agentCode, name }) => [agentCode, name]));

	return running.flatMap((row, i) => {
		const score = scores[i];
		// deleted since `running` was read
		if (score == null) return [];
		return [
			{
				...summaryOf(row),
				members: score.members.map((member) => ({
					agentCode: member.agentCode,
					name: names.get(member.agentCode) ?? null,
					points: member.total,
				})),
			},
		];
	});
}

export interface JoinableChallenge {
	id: string;
	title: string;
	/** yyyy-mm-dd */
	startsOn: string;
	/** yyyy-mm-dd */
	endsOn: string;
	/** starts after `today` */
	upcoming: boolean;
}

/**
 * the challenges still to end on `today` that the agent is not a member of: running ones by the
 * soonest end, then upcoming ones by the soonest start
 */
export async function readJoinableChallenges(
	db: Db,
	agentCode: string,
	today: string,
): Promise<JoinableChallenge[]> {
	const joined = db
		.select({ challengeId: challengeMember.challengeId })
		.from(challengeMember)
		.where(eq(challengeMember.agentCode, agentCode));
	const rows = await db
		.select({
			id: challenge.id,
			title: challenge.title,
			startsOn: challenge.startDate,
			endsOn: challenge.endDate,
		})
		.from(challenge)
		.where(and(gte(challenge.endDate, today), notInArray(challenge.id, joined)))
		.orderBy(asc(challenge.title), asc(challenge.id));
	const soonest = (row: JoinableChallenge) =>
		row.upcoming ? row.startsOn : row.endsOn;
	return rows
		.map((row) => ({ ...row, upcoming: row.startsOn > today }))
		.sort(
			(a, b) =>
				Number(a.upcoming) - Number(b.upcoming) ||
				soonest(a).localeCompare(soonest(b)),
		);
}
