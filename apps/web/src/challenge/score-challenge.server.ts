import { and, asc, eq, gte, inArray, lte, min, or, sum } from "drizzle-orm";
import { notSuperseded } from "@/activity/activity.server";
import { toCentavo } from "@/carrier/money";
import type { Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	type ChallengeStep,
	challenge,
	challengeMember,
	challengeRow,
	challengeRowClient,
	challengeRowRule,
	challengeRowVariant,
	napRow,
	recruit,
	recruitItem,
	user,
} from "@/db/schema";
import { shiftDays } from "@/lib/manila-week";
import { countedCareerPreview } from "@/recruit/career-preview";
import {
	type ClientHistory,
	isClientMatch,
	type RowClient,
	readClientHistories,
	rowClientColumns,
	rowClientOf,
} from "./row-clients.server";

/** one row's take for one agent: the matching rows counted, and the points they paid after caps */
export interface RowScore {
	rowId: string;
	count: number;
	points: number;
}

export interface MemberScore {
	agentCode: string;
	/** in the challenge's row order, one per row whether it paid or not */
	rows: RowScore[];
	total: number;
}

export interface ChallengeScore {
	challengeId: string;
	members: MemberScore[];
}

/** what narrows a row beyond its variants. a null is no such condition */
export interface RowRule {
	/** counts the distinct days with a match rather than the matches */
	countDays: boolean;
	/** in centavos; narrows an issued row only */
	minApi: number | null;
}

/** a row with no rule row reads as this, so a rule of defaults and none are one shape */
export const NO_RULE: RowRule = {
	countDays: false,
	minApi: null,
};

/** a row as the scorer reads it: its base, its dials, and what narrows it */
interface PricedRow {
	id: string;
	funnelStep: ChallengeStep | null;
	activityTypeId: string | null;
	pointsEach: number;
	forEveryN: number | null;
	dailyCap: number | null;
	totalCap: number | null;
	variantIds: string[];
	rule: RowRule;
	client: RowClient | null;
}

/**
 * a challenge's standings, computed on read over its window: nothing is stored, so two challenges
 * over the same days score the same activities each on its own. null when no such challenge
 */
export async function scoreChallenge(
	db: Db,
	challengeId: string,
): Promise<ChallengeScore | null> {
	const [found, priced, narrowed, members] = await db.batch([
		db.select().from(challenge).where(eq(challenge.id, challengeId)),
		db
			.select({
				id: challengeRow.id,
				funnelStep: challengeRow.funnelStep,
				activityTypeId: challengeRow.activityTypeId,
				pointsEach: challengeRow.pointsEach,
				forEveryN: challengeRow.forEveryN,
				dailyCap: challengeRow.dailyCap,
				totalCap: challengeRow.totalCap,
				countDays: challengeRowRule.countDays,
				minApi: challengeRowRule.minApi,
				...rowClientColumns,
			})
			.from(challengeRow)
			.leftJoin(challengeRowRule, eq(challengeRowRule.rowId, challengeRow.id))
			.leftJoin(
				challengeRowClient,
				eq(challengeRowClient.rowId, challengeRow.id),
			)
			.where(eq(challengeRow.challengeId, challengeId))
			.orderBy(asc(challengeRow.sortOrder), asc(challengeRow.id)),
		db
			.select({
				rowId: challengeRowVariant.rowId,
				variantId: challengeRowVariant.variantId,
			})
			.from(challengeRowVariant)
			.innerJoin(challengeRow, eq(challengeRow.id, challengeRowVariant.rowId))
			.where(eq(challengeRow.challengeId, challengeId)),
		db
			.select({
				agentCode: challengeMember.agentCode,
				appointmentDate: agent.appointmentDate,
			})
			.from(challengeMember)
			.leftJoin(agent, eq(agent.agentCode, challengeMember.agentCode))
			.where(eq(challengeMember.challengeId, challengeId))
			.orderBy(asc(challengeMember.agentCode)),
	]);
	const window = found[0];
	if (window === undefined) return null;
	const rows: PricedRow[] = priced.map(
		({
			countDays,
			minApi,
			occupationId,
			reachedStep,
			neverStep,
			idleDays,
			...row
		}) => ({
			...row,
			rule: {
				countDays: countDays ?? NO_RULE.countDays,
				minApi,
			},
			client: rowClientOf({ occupationId, reachedStep, neverStep, idleDays }),
			variantIds: narrowed
				.filter((one) => one.rowId === row.id)
				.map((one) => one.variantId),
		}),
	);
	const [activities, histories] = await Promise.all([
		windowActivities(db, challengeId, window),
		// history is read only when a row asks for it: most challenges pay for any client
		rows.some((row) => row.client !== null)
			? readClientHistories(db, membersOf(db, challengeId), window.startDate)
			: new Map<string, ClientHistory>(),
	]);
	const paysFor = (row: PricedRow, clientId: string | null) => {
		if (row.client === null) return true;
		const history = clientId === null ? undefined : histories.get(clientId);
		return (
			history !== undefined &&
			isClientMatch(row.client, history, window.startDate)
		);
	};

	return {
		challengeId,
		members: members.map(({ agentCode, appointmentDate }) => {
			const countsOn = firstDaysOf(window.firstDaysFromCoded, appointmentDate);
			const own = activities.filter((a) => countsOn(a.date));
			const scored = rows.map((row) => {
				const days = daysMatching(row, agentCode, own, paysFor);
				return {
					rowId: row.id,
					count: [...days.values()].reduce((sum, n) => sum + n, 0),
					points: pointsFor(row, days),
				};
			});
			return {
				agentCode,
				rows: scored,
				total: scored.reduce((sum, row) => sum + row.points, 0),
			};
		}),
	};
}

/**
 * the challenge-wide window from coded, as the days one member's activities count on: day one is
 * their appointment date. never coded is no day at all, so the rule can't pay a member it can't place
 */
function firstDaysOf(
	firstDays: number | null,
	appointmentDate: string | null,
): (date: string) => boolean {
	if (firstDays === null) return () => true;
	if (appointmentDate === null) return () => false;
	const last = shiftDays(appointmentDate, firstDays - 1);
	return (date) => date >= appointmentDate && date <= last;
}

const membersOf = (db: Db, challengeId: string) =>
	db
		.select({ agentCode: challengeMember.agentCode })
		.from(challengeMember)
		.where(eq(challengeMember.challengeId, challengeId));

interface WindowEvent {
	date: string;
	agentCode: string;
	helpedBy: string | null;
	/** the client a funnel move was on; null on every other event */
	clientId: string | null;
	funnelStep: ChallengeStep | null;
	activityTypeId: string | null;
	variantIds: string[];
	/** an issued policy's api, its issue rows in the window summed; null on everything else */
	api: number | null;
}

/**
 * the window's activities touching any member, as the current view holds them, their issued
 * policies and their recruits' career previews. `unitWindow`'s predicate but its own projection: a
 * variant is reached through the activity's id, which that read does not carry
 */
async function windowActivities(
	db: Db,
	challengeId: string,
	window: { startDate: string; endDate: string },
): Promise<WindowEvent[]> {
	const members = membersOf(db, challengeId);
	const [rows, issues, previews] = await db.batch([
		db
			.select({
				id: activity.id,
				date: activity.activityDate,
				agentCode: activity.agentCode,
				helpedBy: activity.helpedBy,
				clientId: activity.clientId,
				funnelStep: activity.funnelStep,
				activityTypeId: activity.activityTypeId,
				variantId: activityVariantChoice.variantId,
			})
			.from(activity)
			.leftJoin(
				activityVariantChoice,
				eq(activityVariantChoice.activityId, activity.id),
			)
			.where(
				and(
					gte(activity.activityDate, window.startDate),
					lte(activity.activityDate, window.endDate),
					or(
						inArray(activity.agentCode, members),
						inArray(activity.helpedBy, members),
					),
					eq(activity.removal, false),
					notSuperseded(db),
				),
			)
			.orderBy(asc(activity.id)),
		/**
		 * *issued* is in no activity: it is the import's `IS` transaction (spec/import.md §Minimum
		 * data). the ledger holds a row per transaction, so a policy counts once, on its first issue
		 * in the window
		 */
		db
			.select({
				agentCode: napRow.agentCode,
				date: min(napRow.transactionDate).mapWith(String),
				api: sum(napRow.api).mapWith(Number),
			})
			.from(napRow)
			.where(
				and(
					eq(napRow.accountType, "IS"),
					gte(napRow.transactionDate, window.startDate),
					lte(napRow.transactionDate, window.endDate),
					inArray(napRow.agentCode, members),
				),
			)
			.groupBy(napRow.agentCode, napRow.policyNumber),
		/**
		 * *career preview* is a recruit ticked through one, credited to the agent who invited them on
		 * the day ticked: a session the um marked always, an agent's table top once the recruit has
		 * signed in (`countedCareerPreview`). a sign-up alone counts nothing
		 */
		db
			.select({ agentCode: recruit.invitedBy, date: recruitItem.doneOn })
			.from(recruitItem)
			.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
			.leftJoin(user, eq(user.id, recruit.userId))
			.where(
				and(
					countedCareerPreview,
					gte(recruitItem.doneOn, window.startDate),
					lte(recruitItem.doneOn, window.endDate),
					inArray(recruit.invitedBy, members),
				),
			),
	]);

	const activities: WindowEvent[] = [];
	let last: (WindowEvent & { id: string }) | undefined;
	for (const { variantId, ...row } of rows) {
		if (last?.id !== row.id) {
			last = { ...row, variantIds: [], api: null };
			activities.push(last);
		}
		if (variantId !== null) last.variantIds.push(variantId);
	}
	for (const issue of issues) {
		activities.push({
			...issue,
			helpedBy: null,
			clientId: null,
			funnelStep: "issued",
			activityTypeId: null,
			variantIds: [],
		});
	}
	for (const preview of previews) {
		activities.push({
			...preview,
			helpedBy: null,
			clientId: null,
			funnelStep: "career-preview",
			activityTypeId: null,
			variantIds: [],
			api: null,
		});
	}
	return activities;
}

/** one agent's matching rows under one challenge row, counted per day — or 1 a day under count days */
function daysMatching(
	row: PricedRow,
	agentCode: string,
	activities: readonly WindowEvent[],
	paysFor: (row: PricedRow, clientId: string | null) => boolean,
): Map<string, number> {
	const days = new Map<string, number>();
	for (const a of activities) {
		if (
			matches(row, agentCode, a) &&
			isWithinRule(row.rule, a) &&
			paysFor(row, a.clientId)
		) {
			days.set(a.date, row.rule.countDays ? 1 : (days.get(a.date) ?? 0) + 1);
		}
	}
	return days;
}

/**
 * unlike `tallyWindow`, a unit-recorded row scores: the tally skips it so the um's one tick cannot
 * move the figure every agent is ranked on, but a challenge row is the um choosing to pay for an
 * activity, and a unit event is a real one of the agent's day. the borrowed credit follows the
 * tally: the helper's on an activity base, never on a funnel step, which was never their client move
 */
function matches(row: PricedRow, agentCode: string, a: WindowEvent): boolean {
	if (row.funnelStep !== null) {
		return a.agentCode === agentCode && a.funnelStep === row.funnelStep;
	}
	return (
		(a.agentCode === agentCode || a.helpedBy === agentCode) &&
		a.activityTypeId === row.activityTypeId &&
		row.variantIds.every((variantId) => a.variantIds.includes(variantId))
	);
}

const isWithinRule = (rule: RowRule, a: WindowEvent) =>
	rule.minApi === null || (a.api !== null && reaches(a.api, rule.minApi));

/** both sides are whole centavos over 100, so the compare is exact where the summed reals are not */
const reaches = (api: number, floorCentavos: number) =>
	toCentavo(api) >= floorCentavos / 100;

/**
 * walks the days in order. the remainder toward the next "for every n" carries across days; the
 * daily cap then truncates that day's points and the excess is lost, and the rows it spent stay
 * spent. the whole-challenge cap truncates last, over what the daily caps already allowed
 */
function pointsFor(row: PricedRow, days: ReadonlyMap<string, number>): number {
	const n = row.forEveryN ?? 1;
	let running = 0;
	let total = 0;
	for (const date of [...days.keys()].sort()) {
		running += days.get(date) ?? 0;
		const earned = Math.floor(running / n) * row.pointsEach;
		running %= n;
		total += row.dailyCap === null ? earned : Math.min(earned, row.dailyCap);
	}
	return row.totalCap === null ? total : Math.min(total, row.totalCap);
}
