import { eq, inArray } from "drizzle-orm";
import type { CountingSeat } from "@/auth/seat";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	type ApproachPurpose,
	agent,
	client,
	type FunnelStep,
	type RecordedBy,
	user,
} from "@/db/schema";
import { manilaTime } from "@/lib/manila-day";
import { shiftDays } from "@/lib/manila-week";
import {
	readActivityDatesBefore,
	readActivityWindow,
	refuseActivityDate,
	type WindowRow,
} from "./activity.server";
import { type CatalogueCategory, readCatalogue } from "./catalogue.server";
import { readLoggableActivities } from "./log-activity.server";

/** one colleague a row names: the helper an agent tagged, or the agent who tagged them */
export interface HistoryColleague {
	agentCode: string;
	name: string;
}

/**
 * who caused one event. the five sources a row carries, or the colleague whose activity this is:
 * a *helped* event is the tag read from the helper's side, so what caused it is the other agent
 */
export type HistoryCause =
	| { by: RecordedBy }
	| ({ by: "helper" } & HistoryColleague);

/** what happened, named rather than identified: a funnel step, or one of the unit's activities */
export type HistoryWhat =
	| {
			funnelStep: FunnelStep;
			/** the approach's own tag, null on a plain approach and on every other step */
			purpose: ApproachPurpose | null;
			/** the agent's own word for the person the move is on; null where the step carries none */
			clientAlias: string | null;
			/** the client the move is on, so the line can lead to them; null where the step carries none */
			clientId: string | null;
			activityTypeId?: never;
	  }
	| {
			funnelStep?: never;
			purpose?: never;
			clientAlias?: never;
			clientId?: never;
			activityTypeId: string;
			/** the catalogue's name for it, so the screen names no id */
			activityName: string;
			/** the variants it was logged with, named, in the catalogue's order */
			variantNames: string[];
	  };

/**
 * one line of History. the same event repeated on one day is one line carrying each of its
 * activities — a burst of taps is one *approaches* line and not twelve rows, which is what keeps a
 * day of tapping off the wire
 */
export interface HistoryEvent {
	/** the activities this line stands for, newest first; one, unless the day repeated it */
	activityIds: string[];
	/** the newest of them as the manila wall clock reads, hh:mm */
	time: string;
	what: HistoryWhat;
	cause: HistoryCause;
	/** who the agent tagged as having helped; null on a row carrying no tag, and on a borrowed one */
	helper: HistoryColleague | null;
	/**
	 * whether this agent may correct it: their own row, not the unit's, inside the open month, and
	 * no client's move — that one is fixed on the client's own page
	 */
	correctable: boolean;
	/** the same for taking one off, on the same terms */
	removable: boolean;
}

/** one day of History: its events, newest first, and no total of them */
export interface HistoryEventDay {
	date: string;
	events: HistoryEvent[];
}

export interface ActivityHistoryPage {
	/** newest day first */
	days: HistoryEventDay[];
	/** pass back as `before` for the next page; null when no earlier day carries an event */
	nextCursor: string | null;
}

/**
 * one agent's past events, newest day first, a page of days at a time: the days before `before`,
 * at most `limit` of them, and a cursor onto the page under it. an omitted `before` is the first
 * page, which starts at today — an agent who logs an approach reads it back here.
 *
 * read through the activity window rather than off the table, so the days the agent was tagged as
 * a helper on are on it without their having logged anything
 */
export async function readActivityHistory(
	db: Db,
	agentCode: string,
	page: { before?: string; limit: number },
	today: string,
): Promise<ActivityHistoryPage> {
	// the bound is exclusive, so today counts only with the day after it as the bound. no page
	// reaches past that one: a day nobody has reached is nobody's to read back
	const latest = shiftDays(today, 1);
	const before =
		page.before !== undefined && page.before < latest ? page.before : latest;
	// one past the page says whether an earlier day exists without a second query
	const dates = await readActivityDatesBefore(
		db,
		agentCode,
		before,
		page.limit + 1,
	);
	const shown = dates.slice(0, page.limit);
	const oldest = shown.at(-1);
	const newest = shown[0];
	const nextCursor = dates.length > page.limit ? (oldest ?? null) : null;
	if (oldest === undefined || newest === undefined) {
		return { days: [], nextCursor };
	}
	const rows = await readActivityWindow(db, agentCode, {
		start: oldest,
		end: newest,
	});
	// each lookup only where the page has something for it to name: a page of nothing but approaches
	// carries no catalogue activity, no client and no colleague
	const [catalogue, aliases, colleagues] = await Promise.all([
		rows.some((row) => row.activityTypeId !== null)
			? readCatalogue(db)
			: Promise.resolve([]),
		rows.some((row) => row.clientId !== null)
			? readClientAliases(db, agentCode)
			: Promise.resolve(new Map<string, string>()),
		readAgentNames(db, colleaguesOn(rows, agentCode)),
	]);
	const named = { ...catalogueNames(catalogue), aliases, colleagues };

	// newest first, within a day as across them: the day reads down from the evening
	const byDate = new Map<string, WindowRow[]>(shown.map((date) => [date, []]));
	for (const row of [...rows].reverse()) byDate.get(row.date)?.push(row);
	return {
		days: shown.map((date) => ({
			date,
			events: eventsOf(byDate.get(date) ?? [], named, today),
		})),
		nextCursor,
	};
}

export interface HistoryScreen {
	/** null on a seat carrying no agent code, which has no day at all */
	page: ActivityHistoryPage | null;
	/** the manila day the page was read against, so the newest heading reads as the day it is */
	today: string;
	/** what a correction may name, which is the list *Log activity* offers and nothing more */
	loggable: CatalogueCategory[];
}

/** one page of the event log with what a correction on it is held to; Activity's first load adds its challenges */
export async function readHistoryScreenAs(
	db: Db,
	seat: CountingSeat,
	page: { before?: string; limit: number },
	today: string,
): Promise<HistoryScreen> {
	if (seat.agentCode === null) return { page: null, today, loggable: [] };
	const [read, loggable] = await Promise.all([
		readActivityHistory(db, seat.agentCode, page, today),
		readLoggableActivities(db),
	]);
	return { page: read, today, loggable };
}

/** everything a page's rows are named from, gathered once rather than per row */
interface Names {
	activities: Map<string, string>;
	variants: Map<string, string>;
	aliases: Map<string, string>;
	colleagues: Map<string, string>;
}

/**
 * one day's rows as its lines, newest first, the repeats of one event folded into the line its
 * newest holds. the fold is across the whole day rather than over neighbours: a day that went
 * approach, post, approach reads as one *approaches* line and one post, not three lines
 */
function eventsOf(
	rows: readonly WindowRow[],
	named: Names,
	today: string,
): HistoryEvent[] {
	const lines = new Map<string, HistoryEvent>();
	for (const row of rows) {
		const key = lineKey(row);
		const line = lines.get(key);
		// a folded row costs its id and nothing else: a day of tapping is not a day of objects
		if (line !== undefined) {
			line.activityIds.push(row.id);
			continue;
		}
		const event = eventOf(row, named, today);
		if (event !== undefined) lines.set(key, event);
	}
	return [...lines.values()];
}

/** what makes two rows on one day the same line: everything a reader would see of them */
const lineKey = (row: WindowRow) =>
	[
		row.funnelStep,
		row.purpose,
		row.activityTypeId,
		row.variantIds.join(","),
		row.clientId,
		row.helpedBy,
		row.recordedBy,
		row.helperCredit,
	].join("\t");

function eventOf(
	row: WindowRow,
	named: Names,
	today: string,
): HistoryEvent | undefined {
	const what = whatOf(row, named);
	if (what === undefined) return undefined;
	// the unit's rows are beyond the agent's reach, and a month nobody reopens is beyond everyone's.
	// the day is asked of the write's own rule rather than the day correction's: an event is the
	// agent's to fix on the day they logged it, where a day's counts had to be closed first
	const own =
		!row.helperCredit &&
		row.recordedBy !== "unit" &&
		refuseActivityDate(row.date, today) === undefined;
	return {
		activityIds: [row.id],
		time: manilaTime(row.recordedAt),
		what,
		cause: row.helperCredit
			? { by: "helper", ...colleague(row.ownedBy, named) }
			: { by: row.recordedBy },
		helper:
			row.helperCredit || row.helpedBy === null
				? null
				: colleague(row.helpedBy, named),
		// a client's move is that client's own page's, both halves of it: a correction has no way to
		// name a client, and taking a move off here would move their step from a screen that never
		// names them
		correctable: own && row.clientId === null,
		removable: own && row.clientId === null,
	};
}

function whatOf(row: WindowRow, named: Names): HistoryWhat | undefined {
	if (row.activityTypeId !== null) {
		return {
			activityTypeId: row.activityTypeId,
			activityName:
				named.activities.get(row.activityTypeId) ?? row.activityTypeId,
			variantNames: row.variantIds.map(
				(variantId) => named.variants.get(variantId) ?? variantId,
			),
		};
	}
	// the check constraint pairs the two columns, so a row with no activity carries a step; a row
	// with neither is no event, and is left off rather than named after a column that is null
	if (row.funnelStep === null) return undefined;
	return {
		funnelStep: row.funnelStep,
		purpose: row.purpose,
		clientAlias:
			row.clientId === null ? null : (named.aliases.get(row.clientId) ?? null),
		clientId: row.clientId,
	};
}

const colleague = (agentCode: string, named: Names): HistoryColleague => ({
	agentCode,
	name: named.colleagues.get(agentCode) ?? agentCode,
});

/** the catalogue as two lookups: what an activity is called, and what a variant is */
function catalogueNames(catalogue: CatalogueCategory[]) {
	const activities = new Map<string, string>();
	const variants = new Map<string, string>();
	for (const group of catalogue) {
		for (const offer of group.activities) {
			activities.set(offer.id, offer.name);
			for (const axis of offer.axes) {
				for (const variant of axis.variants)
					variants.set(variant.id, variant.name);
			}
		}
	}
	return { activities, variants };
}

/** the other agents a page's rows name: the helpers tagged, and whoever tagged this agent */
const colleaguesOn = (rows: readonly WindowRow[], agentCode: string) =>
	[
		...new Set(
			rows.map((row) => (row.helperCredit ? row.ownedBy : row.helpedBy)),
		),
	].flatMap((code) => (code === null || code === agentCode ? [] : [code]));

/**
 * the agent's own clients by alias. scoped to the owner rather than to the page's client ids: a
 * client's moves are recorded on the agent who owns them, so one bound parameter stands in for a
 * list d1 would bind one id at a time — and the alias is that owner's alone to read back
 */
const readClientAliases = async (db: Db, agentCode: string) =>
	new Map(
		(
			await db
				.select({ id: client.id, alias: client.alias })
				.from(client)
				.where(eq(client.agentCode, agentCode))
		).map((row) => [row.id, row.alias]),
	);

/** d1 binds at most 100 parameters per statement, so a page's colleagues are read in chunks */
const CODES_PER_READ = 90;

/**
 * what to call the colleagues a page names. a seat's own name over the roster's and the code where
 * neither names them, as the team table reads it — a seat closed since the event still reads as
 * somebody rather than as nothing
 */
async function readAgentNames(
	db: Db,
	agentCodes: readonly string[],
): Promise<Map<string, string>> {
	const names = new Map<string, string>();
	for (let from = 0; from < agentCodes.length; from += CODES_PER_READ) {
		const rows = await db
			.select({ agentCode: agent.agentCode, name: agentDisplayName })
			.from(agent)
			.leftJoin(user, eq(user.agentCode, agent.agentCode))
			.where(
				inArray(agent.agentCode, agentCodes.slice(from, from + CODES_PER_READ)),
			);
		for (const row of rows) names.set(row.agentCode, row.name ?? row.agentCode);
	}
	return names;
}
