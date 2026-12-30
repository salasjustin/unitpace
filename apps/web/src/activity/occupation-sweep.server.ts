import {
	and,
	count,
	eq,
	isNotNull,
	max,
	min,
	notExists,
	sql,
} from "drizzle-orm";
import type { Db } from "@/db/client";
import { client, dismissedOccupation, occupation } from "@/db/schema";
import { type Occupation, readOccupations } from "./catalogue.server";
import {
	asDuplicate,
	type ComposeAs,
	type DuplicateName,
	foldAscii,
	refuseSeat,
	type SeatRefusal,
	sameName,
} from "./compose-writes";

/** one word agents typed under *Other*, with the clients carrying it however they capitalised it */
export interface TypedOccupation {
	value: string;
	clientCount: number;
}

/** the sweep: what agents typed, and nothing else about the clients who typed it */
export interface OccupationSweep {
	typed: TypedOccupation[];
	/** the unit's list as the *Fold in* picker offers it, and as *Add* must not duplicate */
	list: Occupation[];
}

/**
 * what agents typed under *Other* and the list those answers are folded into. occupations and
 * counts alone: the table behind *Leave* holds no client and this read joins none, so there is no
 * alias for it to return (the acceptance line ticket t12 puts on every read here)
 */
export async function readOccupationSweep(db: Db): Promise<OccupationSweep> {
	const [rows, list] = await Promise.all([
		db
			.select({ value: min(client.occupationOther), clientCount: count() })
			.from(client)
			.where(and(isNotNull(client.occupationOther), notLeft(db)))
			// the collation the index would use, so *Pharmacist* and *pharmacist* are the one answer.
			// `min` picks the spelling: arbitrary of the two, but the same one on every read
			.groupBy(sql`${client.occupationOther} collate nocase`),
		readOccupations(db),
	]);
	const typed = rows.flatMap((row) =>
		// the group has rows and its column is not null, so the aggregate cannot be — the nullability
		// is `min`'s own, and dropping the row beats asserting it away
		row.value === null
			? []
			: [{ value: row.value, clientCount: row.clientCount }],
	);
	// the sweep she works down: what most clients typed first, and the fold folds the tie so two
	// spellings of one word cannot swap places between two reads of the same rows
	typed.sort(
		(one, other) =>
			other.clientCount - one.clientCount ||
			foldAscii(one.value).localeCompare(foldAscii(other.value)),
	);
	return { list, typed };
}

/**
 * the sweep answers only a word it currently offers. a press against a stale read is refused with
 * the reason rather than absorbed: the sweep is re-read after every write, so the row leaving is
 * itself the report, and a dismissal written for a word nobody carries would ban it unseen
 */
type StaleValue =
	| { ok: false; reason: "value_dismissed" }
	| { ok: false; reason: "value_not_typed" };

type OfferedValue = { ok: true; clientCount: number } | StaleValue;

export interface AddTypedOccupation extends ComposeAs {
	/** the word as the sweep offered it; every capitalisation of it moves */
	value: string;
}

export type AddTypedOccupationResult =
	| { ok: true; id: string; movedClientCount: number }
	| SeatRefusal
	| StaleValue
	/** the list already holds the word: *Fold in* is the answer, and `held` is what to fold into */
	| DuplicateName;

/**
 * *Add*: the typed word joins the unit's list and every client who typed it moves onto it. the new
 * `occupation_id` and the cleared `occupation_other` are one statement, because a row holding both
 * breaks `client_occupation_from_the_list_or_typed`; the insert leads the batch, because the
 * column's foreign key is live and d1 will not turn one off
 */
export async function addTypedOccupation(
	db: Db,
	add: AddTypedOccupation,
): Promise<AddTypedOccupationResult> {
	const seat = refuseSeat(add.actor);
	if (seat) return seat;
	const offered = await offeredValue(db, add.value);
	if (!offered.ok) return offered;
	const held = await refuseHeldOccupation(db, add.value);
	if (held) return held;
	const id = crypto.randomUUID();
	await db.batch([
		db.insert(occupation).values({
			id,
			name: add.value,
			sortOrder: await nextOccupationOrder(db),
		}),
		db
			.update(client)
			.set({ occupationId: id, occupationOther: null })
			.where(sameName(client.occupationOther, add.value)),
	]);
	return { ok: true, id, movedClientCount: offered.clientCount };
}

export interface FoldTypedOccupation extends ComposeAs {
	value: string;
	/** the listed occupation she folds it into */
	intoId: string;
}

export type FoldTypedOccupationResult =
	| { ok: true; movedClientCount: number }
	| SeatRefusal
	| StaleValue
	/** the destination has gone since the picker was filled; the foreign key would refuse it too */
	| { ok: false; reason: "unknown_occupation" };

/**
 * *Fold in*: the clients who typed the word move onto an occupation the list already holds and the
 * word leaves the sweep, because nobody carries it any more. one statement for the pair, as *Add*
 * does it, so no row ever holds a listed occupation and a typed one at once
 */
export async function foldTypedOccupation(
	db: Db,
	fold: FoldTypedOccupation,
): Promise<FoldTypedOccupationResult> {
	const refusal =
		refuseSeat(fold.actor) ?? (await refuseUnknownOccupation(db, fold.intoId));
	if (refusal) return refusal;
	const offered = await offeredValue(db, fold.value);
	if (!offered.ok) return offered;
	await db
		.update(client)
		.set({ occupationId: fold.intoId, occupationOther: null })
		.where(sameName(client.occupationOther, fold.value));
	return { ok: true, movedClientCount: offered.clientCount };
}

export interface LeaveTypedOccupation extends ComposeAs {
	value: string;
}

export type LeaveTypedOccupationResult =
	| { ok: true }
	| SeatRefusal
	| StaleValue;

/**
 * *Leave*: the um has seen the word and it is not an occupation. the dismissal is the whole write —
 * the clients keep what they typed, because the word is theirs and only the list is hers
 */
export async function leaveTypedOccupation(
	db: Db,
	leave: LeaveTypedOccupation,
): Promise<LeaveTypedOccupationResult> {
	const seat = refuseSeat(leave.actor);
	if (seat) return seat;
	const offered = await offeredValue(db, leave.value);
	if (!offered.ok) return offered;
	await db
		.insert(dismissedOccupation)
		.values({ id: crypto.randomUUID(), value: leave.value });
	return { ok: true };
}

/**
 * the listed occupation already holding the word, folded to case. the unique key refuses the insert
 * too, but a constraint violation names no row — and the row is the whole point here, because it is
 * what she folds into instead
 */
const refuseHeldOccupation = async (db: Db, value: string) =>
	asDuplicate(
		await db
			.select({ id: occupation.id, name: occupation.name })
			.from(occupation)
			.where(sameName(occupation.name, value))
			.limit(1),
	);

/**
 * the destination as its own row. the column's foreign key refuses a missing one as a constraint
 * failure, which tells the screen nothing about which half of the press was stale
 */
const refuseUnknownOccupation = async (
	db: Db,
	intoId: string,
): Promise<{ ok: false; reason: "unknown_occupation" } | undefined> =>
	(
		await db
			.select({ id: occupation.id })
			.from(occupation)
			.where(eq(occupation.id, intoId))
			.limit(1)
	).length > 0
		? undefined
		: { ok: false, reason: "unknown_occupation" };

/** how many clients carry the word, however they capitalised it */
async function countClientsTyping(db: Db, value: string) {
	const rows = await db
		.select({ carried: count() })
		.from(client)
		.where(sameName(client.occupationOther, value));
	return rows[0]?.carried ?? 0;
}

/** last in the list the unit composed; the furnished rows start at one, so an empty list does too */
const nextOccupationOrder = async (db: Db) =>
	((await db.select({ highest: max(occupation.sortOrder) }).from(occupation))[0]
		?.highest ?? 0) + 1;

/**
 * the values the um has already left off the list, correlated to the row being grouped. the
 * collation is the index's rather than the column's, so capitalising a dismissed word cannot hand
 * it back to the sweep
 */
const notLeft = (db: Db) =>
	notExists(
		db
			.select({ id: dismissedOccupation.id })
			.from(dismissedOccupation)
			.where(
				sql`${dismissedOccupation.value} = ${client.occupationOther} collate nocase`,
			),
	);

const isDismissed = async (db: Db, value: string) =>
	(
		await db
			.select({ id: dismissedOccupation.id })
			.from(dismissedOccupation)
			.where(sameName(dismissedOccupation.value, value))
			.limit(1)
	).length > 0;

/** the word as the sweep holds it: dismissed already, carried by nobody, or answerable with a count */
async function offeredValue(db: Db, value: string): Promise<OfferedValue> {
	if (await isDismissed(db, value))
		return { ok: false, reason: "value_dismissed" };
	const clientCount = await countClientsTyping(db, value);
	return clientCount === 0
		? { ok: false, reason: "value_not_typed" }
		: { ok: true, clientCount };
}
