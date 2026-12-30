import { and, asc, eq, ne, sql } from "drizzle-orm";
import {
	asDuplicate,
	type ComposeAs,
	type DuplicateName,
	refuseSeat,
	type SeatRefusal,
	sameName,
} from "@/activity/compose-writes";
import { EXAM_ROUTES, type ExamRoute } from "@/activity/exam-routes";
import { RECRUITMENT_STEPS, type RecruitmentGroup } from "@/activity/funnels";
import type { Db } from "@/db/client";
import {
	type JourneyItemKind,
	journeyItem,
	journeyItemRoute,
} from "@/db/schema";
import type { AddableKind } from "./journey-inputs";

export interface JourneyItem {
	/** kept through every rename, reorder and move: a recruit's progress is recorded against it */
	id: string;
	name: string;
	kind: JourneyItemKind;
	note: string | null;
	/** the exam routes it applies to, in `EXAM_ROUTES`' order; empty is every route */
	routes: ExamRoute[];
}

export interface JourneyGroup {
	id: RecruitmentGroup;
	name: string;
	items: JourneyItem[];
}

const routeOrder = new Map<ExamRoute, number>(
	EXAM_ROUTES.map((route, index) => [route.id, index]),
);

/**
 * the admin's recruit journey: the recruitment funnel's eight groups in the funnel's order, each
 * holding its items in the admin's order. the groups are declarations, not rows, so a group holding
 * no item still stands
 */
export async function readJourney(db: Db): Promise<JourneyGroup[]> {
	const [items, routes] = await Promise.all([
		db
			.select({
				id: journeyItem.id,
				name: journeyItem.name,
				kind: journeyItem.kind,
				note: journeyItem.note,
				group: journeyItem.funnelGroup,
			})
			.from(journeyItem)
			.orderBy(asc(journeyItem.sortOrder), asc(journeyItem.id)),
		db
			.select({
				itemId: journeyItemRoute.itemId,
				route: journeyItemRoute.route,
			})
			.from(journeyItemRoute),
	]);
	const routesOf = new Map<string, ExamRoute[]>();
	for (const row of routes) {
		routesOf.set(row.itemId, [...(routesOf.get(row.itemId) ?? []), row.route]);
	}
	return RECRUITMENT_STEPS.map((step) => ({
		id: step.id,
		name: step.name,
		items: items
			.filter((item) => item.group === step.id)
			.map((item) => ({
				id: item.id,
				name: item.name,
				kind: item.kind,
				note: item.note,
				routes: (routesOf.get(item.id) ?? []).sort(
					(a, b) => (routeOrder.get(a) ?? 0) - (routeOrder.get(b) ?? 0),
				),
			})),
	}));
}

export interface AddJourneyItem extends ComposeAs {
	group: RecruitmentGroup;
	name: string;
	kind: AddableKind;
	note?: string | null;
}

export type AddJourneyItemResult =
	| { ok: true; id: string }
	| SeatRefusal
	| DuplicateName;

/**
 * a new requirement, last in its group. the name check and the next position are read inside the
 * insert itself, so a double-pressed add lands once: the table holds no unique key on the name
 */
export async function addJourneyItem(
	db: Db,
	draft: AddJourneyItem,
): Promise<AddJourneyItemResult> {
	const seat = refuseSeat(draft.actor);
	if (seat) return seat;
	const id = crypto.randomUUID();
	await db.run(sql`
		insert into ${journeyItem} (id, name, note, funnel_group, kind, sort_order)
		select ${id}, ${draft.name}, ${draft.note ?? null}, ${draft.group}, ${draft.kind}, ${endOf(draft.group)}
		where not exists (
			select 1 from ${journeyItem}
			where ${journeyItem.funnelGroup} = ${draft.group}
			and ${sameName(journeyItem.name, draft.name)}
		)
	`);
	return (
		(await refuseHeldName(db, draft.group, draft.name, id)) ?? { ok: true, id }
	);
}

type UnknownItem = { ok: false; reason: "unknown_item" };

/** the coding pair, read from the import and typed by the admin: they stay where the board put them */
type FixedItem = {
	ok: false;
	reason: "fixed_item";
	item: { id: string; name: string };
};

const isFixed = (kind: JourneyItemKind) =>
	kind === "coded-on" || kind === "agent-code";

export interface RenameJourneyItem extends ComposeAs {
	itemId: string;
	name: string;
	/** null clears it */
	note: string | null;
}

export type RenameJourneyItemResult =
	| { ok: true }
	| SeatRefusal
	| UnknownItem
	| FixedItem
	| DuplicateName;

/** the name and the note; the id, and so every recruit's progress against it, stays */
export async function renameJourneyItem(
	db: Db,
	rename: RenameJourneyItem,
): Promise<RenameJourneyItemResult> {
	const seat = refuseSeat(rename.actor);
	if (seat) return seat;
	const found = await readItem(db, rename.itemId);
	if (found === undefined) return { ok: false, reason: "unknown_item" };
	const refusal =
		refuseFixed(found) ??
		(await refuseHeldName(db, found.group, rename.name, found.id));
	if (refusal) return refusal;
	await db
		.update(journeyItem)
		.set({ name: rename.name, note: rename.note })
		.where(eq(journeyItem.id, found.id));
	return { ok: true };
}

export interface MoveJourneyItem extends ComposeAs {
	itemId: string;
	toGroup: RecruitmentGroup;
}

export type MoveJourneyItemResult =
	| { ok: true }
	| SeatRefusal
	| UnknownItem
	| FixedItem
	| DuplicateName;

/**
 * to the end of another group, under the same id; its name must be free there. a move into the
 * group it already sits in changes nothing
 */
export async function moveJourneyItem(
	db: Db,
	move: MoveJourneyItem,
): Promise<MoveJourneyItemResult> {
	const seat = refuseSeat(move.actor);
	if (seat) return seat;
	const found = await readItem(db, move.itemId);
	if (found === undefined) return { ok: false, reason: "unknown_item" };
	const fixed = refuseFixed(found);
	if (fixed) return fixed;
	if (found.group === move.toGroup) return { ok: true };
	const clash = await refuseHeldName(db, move.toGroup, found.name, found.id);
	if (clash) return clash;
	await db
		.update(journeyItem)
		.set({ funnelGroup: move.toGroup, sortOrder: endOf(move.toGroup) })
		.where(eq(journeyItem.id, found.id));
	return { ok: true };
}

export interface ReorderJourneyItems extends ComposeAs {
	group: RecruitmentGroup;
	/** every item the group holds, each once, in the new order */
	orderedIds: string[];
}

export type ReorderJourneyItemsResult =
	| { ok: true }
	| SeatRefusal
	/** the order is not the group's items: `held` is what the group holds now, in its order */
	| { ok: false; reason: "wrong_items"; held: string[] }
	| FixedItem;

/**
 * the group's items in the order given. a coding item keeps its own place, so nothing is ordered
 * past it; the ids stay, which is what keeps a recruit's progress with its item
 */
export async function reorderJourneyItems(
	db: Db,
	reorder: ReorderJourneyItems,
): Promise<ReorderJourneyItemsResult> {
	const seat = refuseSeat(reorder.actor);
	if (seat) return seat;
	const held = await db
		.select({
			id: journeyItem.id,
			name: journeyItem.name,
			kind: journeyItem.kind,
		})
		.from(journeyItem)
		.where(eq(journeyItem.funnelGroup, reorder.group))
		.orderBy(asc(journeyItem.sortOrder), asc(journeyItem.id));
	const heldIds = held.map((item) => item.id);
	const asked = new Set(reorder.orderedIds);
	if (
		asked.size !== reorder.orderedIds.length ||
		asked.size !== heldIds.length ||
		!heldIds.every((id) => asked.has(id))
	) {
		return { ok: false, reason: "wrong_items", held: heldIds };
	}
	const displaced = held.find(
		(item, index) =>
			isFixed(item.kind) && reorder.orderedIds[index] !== item.id,
	);
	if (displaced) return fixedItem(displaced);
	const [first, ...rest] = reorder.orderedIds.map((id, index) =>
		db
			.update(journeyItem)
			.set({ sortOrder: index + 1 })
			.where(
				and(eq(journeyItem.id, id), eq(journeyItem.funnelGroup, reorder.group)),
			),
	);
	if (first) await db.batch([first, ...rest]);
	return { ok: true };
}

const readItem = async (db: Db, itemId: string) =>
	(
		await db
			.select({
				id: journeyItem.id,
				name: journeyItem.name,
				group: journeyItem.funnelGroup,
				kind: journeyItem.kind,
			})
			.from(journeyItem)
			.where(eq(journeyItem.id, itemId))
			.limit(1)
	)[0];

type HeldItem = NonNullable<Awaited<ReturnType<typeof readItem>>>;

const fixedItem = (item: { id: string; name: string }): FixedItem => ({
	ok: false,
	reason: "fixed_item",
	item: { id: item.id, name: item.name },
});

const refuseFixed = (found: HeldItem) =>
	isFixed(found.kind) ? fixedItem(found) : undefined;

/** `and` drops an undefined term, so a rename excludes its own row and an add excludes nothing */
const refuseHeldName = async (
	db: Db,
	group: RecruitmentGroup,
	name: string,
	exceptId?: string,
) =>
	asDuplicate(
		await db
			.select({ id: journeyItem.id, name: journeyItem.name })
			.from(journeyItem)
			.where(
				and(
					eq(journeyItem.funnelGroup, group),
					sameName(journeyItem.name, name),
					exceptId === undefined ? undefined : ne(journeyItem.id, exceptId),
				),
			)
			.limit(1),
	);

/** the position after everything a group holds, read inside the write that takes it */
const endOf = (group: RecruitmentGroup) => sql<number>`(
	select coalesce(max(${journeyItem.sortOrder}), 0) + 1 from ${journeyItem}
	where ${journeyItem.funnelGroup} = ${group}
)`;
