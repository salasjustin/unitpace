import { eq, inArray, type SQLWrapper } from "drizzle-orm";
import { readClientMoves } from "@/activity/activity.server";
import {
	CLIENT_STEPS,
	type ClientStep,
	isClientStep,
} from "@/activity/funnels";
import type { Db } from "@/db/client";
import {
	type ChallengeStep,
	challengeRowClient,
	client,
	occupation,
} from "@/db/schema";
import { shiftDays } from "@/lib/manila-week";

/**
 * which clients a client-step row pays for, each condition null where it is off. every one but the
 * occupation reads the client's history as of the challenge's start date, never as of the move
 */
export interface RowClient {
	/** the unit's list only: a job typed under *Other* never matches one */
	occupationId: string | null;
	/** the furthest step the client had reached is at least this one */
	reachedStep: ClientStep | null;
	/** the client had not reached this step */
	neverStep: ClientStep | null;
	/** days from the client's last move to the start, at least this */
	idleDays: number | null;
}

/** the conditions a left join read, or none where no condition row sits beside the row */
export function rowClientOf({
	occupationId,
	reachedStep,
	neverStep,
	idleDays,
}: RowClient): RowClient | null {
	const conditions = { occupationId, reachedStep, neverStep, idleDays };
	return isNoClient(conditions) ? null : conditions;
}

export const isNoClient = (conditions: RowClient) =>
	conditions.occupationId === null &&
	conditions.reachedStep === null &&
	conditions.neverStep === null &&
	conditions.idleDays === null;

/** the columns the scorer and the reads select, beside the row */
export const rowClientColumns = {
	occupationId: challengeRowClient.occupationId,
	reachedStep: challengeRowClient.reachedStep,
	neverStep: challengeRowClient.neverStep,
	idleDays: challengeRowClient.idleDays,
};

/**
 * client conditions on a row no client moves through — an approach, an issued policy, a sign-up or
 * a catalogue activity carry no client, so the row would pay nothing
 */
export type ClientNotOnClientStep = {
	ok: false;
	reason: "client_not_on_client_step";
};

/** an occupation the unit's list does not hold, which the column's key would refuse as a throw */
export type UnknownOccupation = { ok: false; reason: "unknown_occupation" };

/** a row's client conditions against its base and the unit's list; none at all is always fine */
export async function refuseRowClient(
	db: Db,
	funnelStep: ChallengeStep | null,
	client: RowClient | null | undefined,
): Promise<ClientNotOnClientStep | UnknownOccupation | undefined> {
	if (client == null || isNoClient(client)) return undefined;
	if (!isClientStep(funnelStep)) {
		return { ok: false, reason: "client_not_on_client_step" };
	}
	if (client.occupationId === null) return undefined;
	const [listed] = await db
		.select({ id: occupation.id })
		.from(occupation)
		.where(eq(occupation.id, client.occupationId))
		.limit(1);
	return listed === undefined
		? { ok: false, reason: "unknown_occupation" }
		: undefined;
}

/** one client as their history stood on a day: who holds them, their job, and their moves before it */
export interface ClientHistory {
	agentCode: string;
	occupationId: string | null;
	occupationOther: string | null;
	/** the furthest step reached before the day, whatever order the moves were logged in */
	furthest: ClientStep | null;
	/** the latest move before the day; null for a client with none before it */
	lastMoveOn: string | null;
}

/**
 * the clients of one agent, or of every agent a subquery names, each as their history stood on
 * `asOf`: only the moves dated before it count, so a move on the day itself is already in the window
 */
export async function readClientHistories(
	db: Db,
	owners: string | SQLWrapper,
	asOf: string,
): Promise<Map<string, ClientHistory>> {
	const [held, moves] = await Promise.all([
		db
			.select({
				id: client.id,
				agentCode: client.agentCode,
				occupationId: client.occupationId,
				occupationOther: client.occupationOther,
			})
			.from(client)
			.where(
				typeof owners === "string"
					? eq(client.agentCode, owners)
					: inArray(client.agentCode, owners),
			),
		readClientMoves(
			db,
			typeof owners === "string"
				? { agentCode: owners }
				: { agentCodeIn: owners },
			asOf,
		),
	]);
	const histories = new Map<string, ClientHistory>(
		held.map(({ id, ...row }) => [
			id,
			{ ...row, furthest: null, lastMoveOn: null },
		]),
	);
	for (const move of moves) {
		const history = histories.get(move.clientId);
		if (history === undefined) continue;
		if (
			history.furthest === null ||
			stepAt(move.step) > stepAt(history.furthest)
		) {
			history.furthest = move.step;
		}
		// the moves arrive oldest first
		history.lastMoveOn = move.date;
	}
	return histories;
}

const stepAt = (step: ClientStep) => CLIENT_STEPS.indexOf(step);

/**
 * whether a client is one the row pays for, their history read as of the challenge's start. the
 * occupation is the client's own today; the rest is history, and a client with no move before the
 * start has none, so matches no history condition at all
 */
export function isClientMatch(
	conditions: RowClient,
	history: ClientHistory,
	startDate: string,
): boolean {
	const { occupationId, reachedStep, neverStep, idleDays } = conditions;
	if (occupationId !== null && history.occupationId !== occupationId) {
		return false;
	}
	if (reachedStep === null && neverStep === null && idleDays === null) {
		return true;
	}
	const { furthest, lastMoveOn } = history;
	if (furthest === null || lastMoveOn === null) return false;
	return (
		(reachedStep === null || stepAt(furthest) >= stepAt(reachedStep)) &&
		(neverStep === null || stepAt(furthest) < stepAt(neverStep)) &&
		(idleDays === null || lastMoveOn <= shiftDays(startDate, -idleDays))
	);
}
