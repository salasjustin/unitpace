import { and, asc, eq, exists, gte, inArray, lte } from "drizzle-orm";
import { readOccupations } from "@/activity/catalogue.server";
import { type ClientStep, isClientStep } from "@/activity/funnels";
import {
	type AskingSeat,
	type ClientListRow,
	occupationWord,
	readMyClientsAs,
} from "@/clients/clients.server";
import type { Db } from "@/db/client";
import {
	agent,
	challenge,
	challengeMember,
	challengeRow,
	challengeRowClient,
} from "@/db/schema";
import {
	isClientMatch,
	type RowClient,
	readClientHistories,
	rowClientColumns,
	rowClientOf,
} from "./row-clients.server";

/** a running challenge the Clients list can filter to */
export interface ClientChallengeChoice {
	id: string;
	title: string;
}

/** one client-condition row as a client it pays for reads it: the step names it */
export interface ClientRowWorth {
	rowId: string;
	step: ClientStep;
	pointsEach: number;
	/** null is no such dial */
	forEveryN: number | null;
}

export interface ChallengeClientFilter {
	challengeId: string;
	title: string;
	/** in the list's own order, each with every row it matches in the challenge's order */
	clients: (ClientListRow & { rows: ClientRowWorth[] })[];
}

/** the agent's Clients tab: their list, the challenges it can filter to, and the filter picked */
export interface MyClientsTab {
	clients: ClientListRow[];
	/** running today, the agent a member, with at least one row on client history; soonest to end first */
	challenges: ClientChallengeChoice[];
	/** null for no challenge picked, or one that is not among `challenges` */
	filter: ChallengeClientFilter | null;
}

/**
 * the signed-in seat's own clients, and filtered to one of their running challenges, the ones each
 * client-condition row pays for today: the occupation as it stands, the history as of the start.
 * the seat's own code is the only scope, so no filter reaches another agent's clients; a challenge
 * the agent is not in, not running or unknown is no filter rather than a refusal, since it arrives
 * off a url
 */
export async function readMyClientsTabAs(
	db: Db,
	seat: AskingSeat,
	challengeId: string | undefined,
	today: string,
): Promise<MyClientsTab> {
	const { agentCode } = seat;
	if (agentCode === null) return { clients: [], challenges: [], filter: null };
	const [clients, running] = await Promise.all([
		readMyClientsAs(db, seat),
		runningWithClientRows(db, agentCode, today),
	]);
	const challenges = running.map(({ id, title }) => ({ id, title }));
	const picked = running.find((one) => one.id === challengeId);
	if (picked === undefined) return { clients, challenges, filter: null };

	const [rows, histories] = await Promise.all([
		clientRowsOf(db, picked.id),
		readClientHistories(db, agentCode, picked.startDate),
	]);
	const matched = clients.flatMap((row) => {
		const history = histories.get(row.id);
		if (history === undefined) return [];
		const paying = rows.filter((one) =>
			isClientMatch(one.client, history, picked.startDate),
		);
		return paying.length === 0
			? []
			: [{ ...row, rows: paying.map(({ client, ...worth }) => worth) }];
	});
	return {
		clients,
		challenges,
		filter: { challengeId: picked.id, title: picked.title, clients: matched },
	};
}

/**
 * one client-condition row as the um reads it: how many clients it pays for and what they do.
 * derived only — no alias and no client id, which are the logging agent's alone
 */
export interface RowClientCount {
	rowId: string;
	/** clients across the unit the row pays for today */
	clients: number;
	/** the agents holding them */
	agents: number;
	/** the most first, then by word; null is a client with no job written down */
	occupations: { occupation: string | null; clients: number }[];
}

/**
 * each client-condition row of a challenge, in its order, counted over every client of the unit:
 * their occupation as it stands, their history as of the challenge's start. none for a challenge
 * with no such row, or none at all
 */
export async function readRowClientCounts(
	db: Db,
	challengeId: string,
): Promise<RowClientCount[]> {
	const [found] = await db
		.select({ startDate: challenge.startDate })
		.from(challenge)
		.where(eq(challenge.id, challengeId));
	if (found === undefined) return [];
	const rows = await clientRowsOf(db, challengeId);
	if (rows.length === 0) return [];
	const [histories, jobs] = await Promise.all([
		readClientHistories(
			db,
			db.select({ agentCode: agent.agentCode }).from(agent),
			found.startDate,
		),
		readOccupations(db),
	]);
	const named = new Map(jobs.map((job) => [job.id, job.name]));
	return rows.map((row) => {
		const paid = [...histories.values()].filter((history) =>
			isClientMatch(row.client, history, found.startDate),
		);
		const byWord = new Map<string | null, number>();
		for (const history of paid) {
			const word = occupationWord(history, named);
			byWord.set(word, (byWord.get(word) ?? 0) + 1);
		}
		return {
			rowId: row.rowId,
			clients: paid.length,
			agents: new Set(paid.map((history) => history.agentCode)).size,
			occupations: [...byWord]
				.map(([occupation, clients]) => ({ occupation, clients }))
				.sort(byMostThenWord),
		};
	});
}

const byMostThenWord = (
	a: { occupation: string | null; clients: number },
	b: { occupation: string | null; clients: number },
) => {
	if (a.clients !== b.clients) return b.clients - a.clients;
	if (a.occupation === null) return 1;
	if (b.occupation === null) return -1;
	return a.occupation.localeCompare(b.occupation);
};

/** the agent's challenges running on `today` that hold a row on client history */
const runningWithClientRows = (db: Db, agentCode: string, today: string) =>
	db
		.select({
			id: challenge.id,
			title: challenge.title,
			startDate: challenge.startDate,
		})
		.from(challenge)
		.where(
			and(
				lte(challenge.startDate, today),
				gte(challenge.endDate, today),
				inArray(
					challenge.id,
					db
						.select({ challengeId: challengeMember.challengeId })
						.from(challengeMember)
						.where(eq(challengeMember.agentCode, agentCode)),
				),
				exists(
					db
						.select({ id: challengeRow.id })
						.from(challengeRow)
						.innerJoin(
							challengeRowClient,
							eq(challengeRowClient.rowId, challengeRow.id),
						)
						.where(eq(challengeRow.challengeId, challenge.id)),
				),
			),
		)
		.orderBy(asc(challenge.endDate), asc(challenge.title), asc(challenge.id));

/**
 * a challenge's rows that carry client conditions, in its order. the writes put them on a client
 * step only, so the guard below narrows the type and drops nothing
 */
async function clientRowsOf(
	db: Db,
	challengeId: string,
): Promise<(ClientRowWorth & { client: RowClient })[]> {
	const rows = await db
		.select({
			rowId: challengeRow.id,
			step: challengeRow.funnelStep,
			pointsEach: challengeRow.pointsEach,
			forEveryN: challengeRow.forEveryN,
			...rowClientColumns,
		})
		.from(challengeRow)
		.innerJoin(
			challengeRowClient,
			eq(challengeRowClient.rowId, challengeRow.id),
		)
		.where(eq(challengeRow.challengeId, challengeId))
		.orderBy(asc(challengeRow.sortOrder), asc(challengeRow.id));
	return rows.flatMap(
		({ step, occupationId, reachedStep, neverStep, idleDays, ...row }) => {
			const client = rowClientOf({
				occupationId,
				reachedStep,
				neverStep,
				idleDays,
			});
			return isClientStep(step) && client !== null
				? [{ ...row, step, client }]
				: [];
		},
	);
}
