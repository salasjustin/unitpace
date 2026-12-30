import { and, count, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { ExamRoute } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import type { Db } from "@/db/client";
import { agent, recruit, recruitItem, user } from "@/db/schema";
import { monthAfter } from "@/lib/manila-month";
import { CAREER_PREVIEW_ITEM, countedCareerPreview } from "./career-preview";
import {
	type JourneyGroup,
	type JourneyItem,
	readJourney,
} from "./journey.server";
import { isOwed } from "./recruit-record.server";

export interface RecruitmentFunnelGroup {
	id: RecruitmentGroup;
	name: string;
	count: number;
	/** this group over the group before it, percent; null on the first and wherever that group counted nothing */
	ofBefore: number | null;
}

/** one journey item: the recruits who did it in the month */
export interface RecruitmentFunnelItem {
	itemId: string;
	name: string;
	count: number;
}

export interface RecruitmentFunnel {
	/** manila yyyy-mm */
	month: string;
	/** the eight, in the funnel's order */
	groups: RecruitmentFunnelGroup[];
	/**
	 * every item a tick records, in the journey's order: the analytics tab's lines are read off
	 * these. the coding pair reads the recruit instead, and is the *coding* group
	 */
	items: RecruitmentFunnelItem[];
	/**
	 * the analytics tab's *TIN & SSS*: recruits with both proofs handed in, the later of the two in
	 * the month. a pair, so no one item's count holds it
	 */
	tinAndSss: number;
}

const TIN_AND_SSS = ["application-tin", "application-sss"];

const inMonth = (column: AnySQLiteColumn, month: string) =>
	and(gte(column, `${month}-01`), lt(column, `${monthAfter(month)}-01`));

/**
 * past *career preview*, a recruit counts once they have signed in, which verifies the address;
 * narrowed to an inviter, only the recruits from that agent's link count
 */
const countedRecruit = (invitedBy: string | undefined) =>
	and(
		eq(user.emailVerified, true),
		invitedBy === undefined ? undefined : eq(recruit.invitedBy, invitedBy),
	);

/**
 * the recruitment funnel for a manila month: *career preview* is who was ticked through one in it,
 * by `countedCareerPreview`'s rule, *coding* who the agent list appointed in it, and every group
 * between is who cleared it in the month — every item their route owes there done, the last of
 * them in the month. counts only: no recruit is
 * named, and no id leaves the read. `invitedBy` narrows every group to the recruits from that
 * agent's link
 */
export async function readRecruitmentFunnel(
	db: Db,
	month: string,
	invitedBy?: string,
): Promise<RecruitmentFunnel> {
	const whichRecruits = countedRecruit(invitedBy);
	const [journey, [previews], [coded], ticks] = await Promise.all([
		readJourney(db),
		db
			.select({ count: count() })
			.from(recruitItem)
			.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
			.leftJoin(user, eq(user.id, recruit.userId))
			.where(
				and(
					countedCareerPreview,
					inMonth(recruitItem.doneOn, month),
					invitedBy === undefined
						? undefined
						: eq(recruit.invitedBy, invitedBy),
				),
			),
		db
			.select({ count: count() })
			.from(recruit)
			.innerJoin(user, eq(user.id, recruit.userId))
			.innerJoin(agent, eq(agent.agentCode, recruit.agentCode))
			.where(and(whichRecruits, inMonth(agent.appointmentDate, month))),
		ticksOfRecruitsActiveIn(db, month, whichRecruits),
	]);
	const recruits = progressOf(ticks);
	const recruitsWhere = (did: (one: Progress) => boolean) =>
		recruits.filter(did).length;
	const inTheMonth = (day: string | null | undefined) =>
		day?.startsWith(month) ?? false;

	const countOf = (group: JourneyGroup) => {
		if (group.id === "career-preview") return previews?.count ?? 0;
		if (group.id === "coding") return coded?.count ?? 0;
		return recruitsWhere(({ route, doneOn }) =>
			inTheMonth(lastDone(group.items, route, doneOn)),
		);
	};
	const counted = journey.map((group) => ({
		id: group.id,
		name: group.name,
		count: countOf(group),
	}));
	const tickable = journey
		.flatMap((group) => group.items)
		.filter((item) => item.kind !== "coded-on" && item.kind !== "agent-code");
	const pair = tickable.filter((item) => TIN_AND_SSS.includes(item.id));
	return {
		month,
		groups: counted.map((group, index) => {
			const before = counted[index - 1]?.count ?? 0;
			// a share of a group that counted nothing has no reading at all, which is not 0%
			return {
				...group,
				ofBefore: before === 0 ? null : (group.count / before) * 100,
			};
		}),
		items: tickable.map((item) => ({
			itemId: item.id,
			name: item.name,
			// the group's figure, so the career preview's line reads the same rule
			count:
				item.id === CAREER_PREVIEW_ITEM
					? (previews?.count ?? 0)
					: recruitsWhere(({ doneOn }) => inTheMonth(doneOn.get(item.id))),
		})),
		tinAndSss: recruitsWhere(({ route, doneOn }) =>
			inTheMonth(lastDone(pair, route, doneOn)),
		),
	};
}

/**
 * every tick of each counted recruit who ticked something in the month: one who did not cannot
 * have cleared a group in it
 */
const ticksOfRecruitsActiveIn = (
	db: Db,
	month: string,
	whichRecruits: SQL | undefined,
) =>
	db
		.select({
			recruitId: recruitItem.recruitId,
			itemId: recruitItem.itemId,
			doneOn: recruitItem.doneOn,
			examRoute: recruit.examRoute,
		})
		.from(recruitItem)
		.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
		.innerJoin(user, eq(user.id, recruit.userId))
		.where(
			and(
				whichRecruits,
				inArray(
					recruitItem.recruitId,
					db
						.select({ recruitId: recruitItem.recruitId })
						.from(recruitItem)
						.where(inMonth(recruitItem.doneOn, month)),
				),
			),
		);

type Tick = Awaited<ReturnType<typeof ticksOfRecruitsActiveIn>>[number];

/** one recruit's route and the day each item they did was done */
interface Progress {
	route: ExamRoute | null;
	doneOn: Map<string, string>;
}

function progressOf(ticks: Tick[]): Progress[] {
	const recruits = new Map<string, Progress>();
	for (const tick of ticks) {
		const one = recruits.get(tick.recruitId) ?? {
			route: tick.examRoute,
			doneOn: new Map<string, string>(),
		};
		one.doneOn.set(tick.itemId, tick.doneOn);
		recruits.set(tick.recruitId, one);
	}
	return [...recruits.values()];
}

/**
 * the day the last of the items the route owes was done; null while one is still to do, and for a
 * set owing nothing, which no day clears
 */
function lastDone(
	items: JourneyItem[],
	route: ExamRoute | null,
	doneOn: Map<string, string>,
): string | null {
	let latest: string | null = null;
	for (const item of items) {
		if (!isOwed(item, route)) continue;
		const day = doneOn.get(item.id);
		if (day === undefined) return null;
		if (latest === null || day > latest) latest = day;
	}
	return latest;
}
