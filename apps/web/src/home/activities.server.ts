import { and, eq, gte, lte, min, ne, sql } from "drizzle-orm";
import type * as z from "zod";
import { notSuperseded } from "@/activity/activity.server";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import {
	readUnitActivities,
	readUnitAttendees,
	readUnitEvents,
	type UnitEventGroup,
} from "@/activity/unit-event.server";
import {
	type Bounds,
	boundsOf,
	type PerformanceView,
	periodOf,
	pullRows,
} from "@/carrier/performance.server";
import type { Db } from "@/db/client";
import { activity as activityRow, napRow, recruit } from "@/db/schema";
import type { DateSpan } from "@/home/unit-activity.server";
import { monthOf } from "@/lib/manila-month";
import { type RecruitRow, readRecruits } from "@/recruit/recruit-record.server";
import {
	type RecruitmentFunnel,
	readRecruitmentFunnel,
} from "@/recruit/recruitment-funnel.server";
import type { HelperChoice } from "@/team/helper-choices";
import {
	readUnitAgentFilter,
	type UnitAgentFilter,
} from "@/team/unit-agent-filter.server";
import type {
	recruitmentTabInput,
	unitEventsPageInput,
} from "./activities-inputs";
import { type ActivitySpan, readActivitySpan } from "./activity-span.server";
import { type ClientMix, readClientMix } from "./client-mix.server";
import {
	NOTHING_LOGGED,
	type SalesFunnelStep,
	salesFunnel,
} from "./sales-funnel";

export interface SalesTab {
	/** the whole unit over the period picked: the agent table */
	activity: ActivitySpan;
	/** the five sales-funnel cards over `activity.span` */
	funnel: SalesFunnelStep[];
	/** what the unit learns from its clients over `activity.span`: *Cold or warm* and *By occupation* */
	clients: ClientMix;
	/** the days a custom span may be picked from; null before anything is logged or imported */
	bounds: Bounds | null;
}

export interface RecruitmentTab {
	/** the manila day the tab is read on */
	date: string;
	/** the journey's eight groups over the month the um picked, the current manila month by default */
	recruitment: RecruitmentFunnel;
}

export interface UnitEventsTab {
	/** the manila day the tab is read on */
	date: string;
	/** what *Log a unit activity* offers: the activities the catalogue says the unit records */
	unitActivities: CatalogueCategory[];
	/** who the tick list offers: the whole unit in force today, the um among them */
	attendees: HelperChoice[];
	/** the unit's own events over the days the open month still holds, newest day first */
	unitEvents: UnitEventGroup[];
}

/**
 * the Sales page (spec/product.md §5), over the period production's toggle reads: month to
 * date, year to date, or the days picked. every figure is derived from the activity record.
 *
 * with `agentCode`, the funnel and the client mix are that agent's own; the agent table stays the
 * whole unit's, ranked, since it is where the agent is read against everyone else
 */
export async function readSalesTab(
	db: Db,
	view: PerformanceView,
	agentCode?: string,
): Promise<SalesTab> {
	const span = periodOf(view);
	const [activity, clients, [issued], [counted], pulls] = await Promise.all([
		readActivitySpan(db, span),
		readClientMix(db, span, agentCode),
		issuedOver(db, span, agentCode),
		firstCounted(db),
		pullRows(db),
	]);
	const logged =
		agentCode === undefined
			? activity.unit
			: // a seat that left and logged nothing in the span has no row
				(activity.rows.find((row) => row.agentCode === agentCode)?.counts ??
				NOTHING_LOGGED);
	return {
		activity,
		funnel: salesFunnel(logged, issued?.cases ?? 0),
		clients,
		bounds: salesBounds(counted?.date ?? null, boundsOf(pulls), view.date),
	};
}

export interface SalesPage extends SalesTab, UnitAgentFilter {}

/**
 * the um's whole Sales page in one read: the tab and the agent filter. narrowed to an agent the
 * unit carries, the funnel and client mix are theirs and `agent` marks their row; a code the unit
 * never carried reads the whole unit
 */
export async function readSalesPage(
	db: Db,
	input: PerformanceView & { agent?: string },
): Promise<SalesPage> {
	const { agent, ...view } = input;
	const filter = await readUnitAgentFilter(db, agent, view.date);
	return {
		...(await readSalesTab(db, view, filter.agent ?? undefined)),
		...filter,
	};
}

/**
 * the custom picker's range: from the unit's first counted activity or the import's first covered
 * day, whichever is earlier, through today — activity is logged daily, so no pull caps the range
 */
function salesBounds(
	firstCounted: string | null,
	imported: Bounds | null,
	today: string,
): Bounds | null {
	const earliest =
		imported === null ||
		(firstCounted !== null && firstCounted < imported.earliest)
			? firstCounted
			: imported.earliest;
	return earliest === null ? null : { earliest, latest: today };
}

/**
 * the Recruitment page's funnel. `recruitMonth`, yyyy-mm, defaults to the current manila month:
 * the Sales page's period says nothing about recruiting
 */
export async function readRecruitmentTab(
	db: Db,
	today: string,
	recruitMonth?: string,
	invitedBy?: string,
): Promise<RecruitmentTab> {
	return {
		date: today,
		recruitment: await readRecruitmentFunnel(
			db,
			recruitMonth ?? monthOf(today),
			invitedBy,
		),
	};
}

export interface RecruitmentPage extends RecruitmentTab, UnitAgentFilter {
	recruits: RecruitRow[];
}

/**
 * the um's whole Recruitment page in one read: the funnel, every recruit, and the agent filter.
 * narrowed to an agent the unit carries, the funnel and the list both hold only the recruits from
 * that agent's link — not-yet-signed-in ones stay on the list, as they do unnarrowed. a code the
 * unit never carried reads the whole unit
 */
export async function readRecruitmentPage(
	db: Db,
	today: string,
	input: z.output<typeof recruitmentTabInput>,
): Promise<RecruitmentPage> {
	const filter = await readUnitAgentFilter(db, input.agent, today);
	const invitedBy = filter.agent ?? undefined;
	const [tab, recruits] = await Promise.all([
		readRecruitmentTab(db, today, input.recruitMonth, invitedBy),
		readRecruits(
			db,
			invitedBy === undefined ? undefined : eq(recruit.invitedBy, invitedBy),
		),
	]);
	return { ...tab, ...filter, recruits };
}

/**
 * Activities' unit events section, with what *Log a unit activity* opens on in the same read: a sheet
 * behind a control that is otherwise instant would show a spinner.
 *
 * with `agentCode`, only the events that agent was ticked in, each keeping its whole room; the sheet's
 * activities and tick list stay the unit's
 */
export async function readUnitEventsTab(
	db: Db,
	today: string,
	agentCode?: string,
): Promise<UnitEventsTab> {
	const [unitActivities, attendees, unitEvents] = await Promise.all([
		readUnitActivities(db),
		readUnitAttendees(db, today),
		readUnitEvents(db, today),
	]);
	return {
		date: today,
		unitActivities,
		attendees,
		unitEvents:
			agentCode === undefined
				? unitEvents
				: unitEvents.filter((group) =>
						group.ticks.some((tick) => tick.agentCode === agentCode),
					),
	};
}

export interface UnitEventsPage extends UnitEventsTab, UnitAgentFilter {}

/**
 * Activities' unit events and the agent filter in one read. a code the unit never carried reads
 * every event
 */
export async function readUnitEventsPage(
	db: Db,
	today: string,
	input: z.output<typeof unitEventsPageInput>,
): Promise<UnitEventsPage> {
	const filter = await readUnitAgentFilter(db, input.agent, today);
	return {
		...(await readUnitEventsTab(db, today, filter.agent ?? undefined)),
		...filter,
	};
}

/** the day of the unit's first activity an agent's figure counts; a row the unit recorded moves none */
const firstCounted = (db: Db) =>
	db
		.select({ date: min(activityRow.activityDate) })
		.from(activityRow)
		.where(
			and(
				ne(activityRow.recordedBy, "unit"),
				eq(activityRow.removal, false),
				notSuperseded(db),
			),
		);

/**
 * the funnel's fifth card: case credit issued over the span the other four are read over. it comes
 * from the import as it always has — the file carries policy numbers and agent codes, so nothing
 * joins it to a client (plan/activity-record/brief.md §Clients and the sales funnel) — and a
 * reversal's −1 nets off, as the production card's cases do
 */
const issuedOver = (db: Db, span: DateSpan, agentCode?: string) =>
	db
		.select({ cases: sql<number>`coalesce(sum(${napRow.ccCredit}), 0)` })
		.from(napRow)
		.where(
			and(
				gte(napRow.transactionDate, span.start),
				lte(napRow.transactionDate, span.end),
				agentCode === undefined ? undefined : eq(napRow.agentCode, agentCode),
			),
		);
