import { eq } from "drizzle-orm";
import { EXAM_ROUTES } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import type { Db } from "@/db/client";
import {
	type CareerPreviewVia,
	type JourneyItemKind,
	recruit,
} from "@/db/schema";
import {
	isOwed,
	type RecruitJourneyGroup,
	type RecruitJourneyItem,
	type RecruitPage,
	readRecruit,
} from "./recruit-record.server";

/** groups shown past the current one; the rest stay fogged until the recruit gets close */
const GROUPS_AHEAD = 2;

/** an item on the recruit's route; a payment says nothing of how much or how to pay, the page words it *Due* */
export interface MyJourneyItem {
	name: string;
	kind: JourneyItemKind;
	/** `current` is the first item still to do: the board's *where you are* */
	state: "done" | "current" | "open";
	/** manila yyyy-mm-dd; *date coded* the agent list's appointment date, *agent code* none */
	doneOn?: string;
	/** a done *agent code*: the recruit's own code */
	value?: string;
	/** an undone item's upcoming session: its day, time, place and link, never who else is in it */
	scheduled?: {
		on: string;
		/** manila hh:mm, 24-hour */
		startsAt: string | null;
		place: string | null;
		meetingLink: string | null;
	};
}

interface GroupShown {
	id: RecruitmentGroup;
	name: string;
	/** items done, of `total`: the ones the recruit's route owes */
	done: number;
	total: number;
}

export type MyJourneyGroup =
	| (GroupShown & {
			state: "done";
			/** manila yyyy-mm-dd its last owed item was done */
			doneOn?: string;
			/** the career preview group's own: how the recruit got through it */
			via?: CareerPreviewVia;
	  })
	/** the one group opened, with the items the recruit's route asks for */
	| (GroupShown & { state: "current"; items: MyJourneyItem[] })
	| (GroupShown & { state: "ahead" });

/** a recruit's own status page: the groups up to the current one and the two after it, no further */
export interface MyJourney {
	/** the exam route's name, null until the admin names one */
	examRoute: string | null;
	groups: MyJourneyGroup[];
	/** groups follow past the last one shown */
	more: boolean;
}

/**
 * keyed on the sign-in, never on a recruit id the caller hands in, so a session reads only its own
 * record; a seat's sign-in holds none and answers null
 */
export async function readMyJourney(
	db: Db,
	userId: string,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<MyJourney | null> {
	const [own] = await db
		.select({ id: recruit.id })
		.from(recruit)
		.where(eq(recruit.userId, userId))
		.limit(1);
	const page = own && (await readRecruit(db, own.id, today));
	return page ? journeyOf(page) : null;
}

function journeyOf(page: RecruitPage): MyJourney {
	const onRoute = (group: RecruitJourneyGroup) =>
		group.items.filter((item) => isOwed(item, page.examRoute));
	const current = page.groups.findIndex(
		(group) => group.id === page.currentGroup,
	);
	const last = current === -1 ? page.groups.length - 1 : current + GROUPS_AHEAD;
	return {
		examRoute:
			EXAM_ROUTES.find((route) => route.id === page.examRoute)?.name ?? null,
		groups: page.groups.slice(0, last + 1).map((group, index) => {
			const owed = onRoute(group);
			const shown = {
				id: group.id,
				name: group.name,
				done: owed.filter((item) => item.done).length,
				total: owed.length,
			};
			if (index === current) {
				return {
					...shown,
					state: "current",
					items: itemsOf(owed, page.agentCode),
				};
			}
			if (index < current || current === -1) {
				const via = owed.find((item) => item.progress?.via)?.progress?.via;
				return {
					...shown,
					state: "done",
					doneOn: lastDoneOn(owed),
					...(via && { via }),
				};
			}
			return { ...shown, state: "ahead" };
		}),
		more: last < page.groups.length - 1,
	};
}

function itemsOf(
	items: RecruitJourneyItem[],
	agentCode: string | null,
): MyJourneyItem[] {
	let marked = false;
	return items.map((item) => {
		const shown = { name: item.name, kind: item.kind };
		if (item.done) {
			const doneOn = item.progress?.doneOn;
			const value = item.kind === "agent-code" ? agentCode : null;
			return {
				...shown,
				state: "done",
				...(doneOn && { doneOn }),
				...(value && { value }),
			};
		}
		const scheduled = item.session && {
			on: item.session.heldOn,
			startsAt: item.session.startsAt,
			place: item.session.place,
			meetingLink: item.session.meetingLink,
		};
		const open = { ...shown, ...(scheduled && { scheduled }) };
		if (marked) return { ...open, state: "open" };
		marked = true;
		return { ...open, state: "current" };
	});
}

const lastDoneOn = (items: RecruitJourneyItem[]) =>
	items
		.map((item) => item.progress?.doneOn)
		.filter((day) => day !== undefined)
		.sort()
		.at(-1);
