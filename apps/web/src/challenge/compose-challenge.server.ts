import {
	and,
	asc,
	desc,
	eq,
	exists,
	gt,
	inArray,
	max,
	ne,
	or,
} from "drizzle-orm";
import {
	type CreateActivity,
	type CreateActivityResult,
	createActivity,
} from "@/activity/compose-catalogue.server";
import {
	asDuplicate,
	type ComposeAs,
	type DuplicateName,
	refuseSeat,
	type SeatRefusal,
	sameName,
} from "@/activity/compose-writes";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	activityType,
	activityVariant,
	agent,
	type ChallengeStep,
	challenge,
	challengeGroup,
	challengeMember,
	challengeRow,
	challengeRowClient,
	challengeRowRule,
	challengeRowVariant,
	user,
} from "@/db/schema";
import {
	type ClientNotOnClientStep,
	isNoClient,
	type RowClient,
	refuseRowClient,
	rowClientColumns,
	rowClientOf,
	type UnknownOccupation,
} from "./row-clients.server";
import {
	type ChallengeScore,
	NO_RULE,
	type RowRule,
	scoreChallenge,
} from "./score-challenge.server";

/** one priced line as the um composed it, with the names its base reads under */
export interface ChallengeRowDetail {
	id: string;
	/** a funnel step, or null where the row is based on an activity */
	funnelStep: ChallengeStep | null;
	activityTypeId: string | null;
	activityName: string | null;
	/** every variant an activity must carry to count, in the catalogue's order; none is the whole activity */
	variants: { id: string; name: string }[];
	/** the row's other conditions; a row with none reads as every one off */
	rule: RowRule;
	/** which clients a client-step row pays for; null on every row with no such condition */
	client: RowClient | null;
	pointsEach: number;
	/** null is no such dial, never 0 */
	forEveryN: number | null;
	/** in points, as the scorer reads it */
	dailyCap: number | null;
	totalCap: number | null;
	/** the challenge's own heading the row sits under, or null for none */
	groupId: string | null;
}

/** a heading the challenge groups its rows under, apart from the unit's categories */
export interface ChallengeGroupDetail {
	id: string;
	name: string;
}

/** a target each member meets on their own points, never an input to scoring */
export interface ChallengeGoal {
	points: number;
}

export interface ChallengeMemberDetail {
	agentCode: string;
	/** the seat's name, else the carrier's spelling; null while neither names the code */
	name: string | null;
}

/** one challenge on the list */
export interface ChallengeSummary {
	id: string;
	title: string;
	startDate: string;
	endDate: string;
	/** null where the challenge sets none */
	goal: ChallengeGoal | null;
	/** what the challenge is worth, in the um's words; nothing is owed or paid through the app */
	prize: string | null;
	/**
	 * every row counts only a member's first this many days from their appointment date, day one
	 * being that date, and nothing for a member with none. null is no such window
	 */
	firstDaysFromCoded: number | null;
}

export interface ChallengeDetail extends ChallengeSummary {
	/** in the um's order */
	groups: ChallengeGroupDetail[];
	/** in the um's order */
	rows: ChallengeRowDetail[];
	members: ChallengeMemberDetail[];
	score: ChallengeScore;
}

export function summaryOf({
	goalPoints,
	...window
}: typeof challenge.$inferSelect): ChallengeSummary {
	const goal = goalPoints === null ? null : { points: goalPoints };
	return { ...window, goal };
}

/** every challenge the unit holds, the latest start first; several may run at once */
export async function readChallenges(db: Db): Promise<ChallengeSummary[]> {
	const found = await db
		.select()
		.from(challenge)
		.orderBy(desc(challenge.startDate), asc(challenge.id));
	return found.map(summaryOf);
}

/** one challenge as composed, and its standings as they read now. null when no such challenge */
export async function readChallenge(
	db: Db,
	challengeId: string,
): Promise<ChallengeDetail | null> {
	// not a d1 batch: its raw rows map two joined `name` columns onto the wrong fields
	const [found, groups, rows, narrowed, members, score] = await Promise.all([
		db.select().from(challenge).where(eq(challenge.id, challengeId)),
		db
			.select({ id: challengeGroup.id, name: challengeGroup.name })
			.from(challengeGroup)
			.where(eq(challengeGroup.challengeId, challengeId))
			.orderBy(asc(challengeGroup.sortOrder), asc(challengeGroup.id)),
		db
			.select({
				id: challengeRow.id,
				funnelStep: challengeRow.funnelStep,
				activityTypeId: challengeRow.activityTypeId,
				activityName: activityType.name,
				countDays: challengeRowRule.countDays,
				minApi: challengeRowRule.minApi,
				...rowClientColumns,
				pointsEach: challengeRow.pointsEach,
				forEveryN: challengeRow.forEveryN,
				dailyCap: challengeRow.dailyCap,
				totalCap: challengeRow.totalCap,
				groupId: challengeRow.groupId,
			})
			.from(challengeRow)
			.leftJoin(activityType, eq(activityType.id, challengeRow.activityTypeId))
			.leftJoin(challengeRowRule, eq(challengeRowRule.rowId, challengeRow.id))
			.leftJoin(
				challengeRowClient,
				eq(challengeRowClient.rowId, challengeRow.id),
			)
			.where(eq(challengeRow.challengeId, challengeId))
			// the scorer's own order, so a row and its score line up by position as well as id
			.orderBy(asc(challengeRow.sortOrder), asc(challengeRow.id)),
		db
			.select({
				rowId: challengeRowVariant.rowId,
				id: activityVariant.id,
				name: activityVariant.name,
			})
			.from(challengeRowVariant)
			.innerJoin(
				activityVariant,
				eq(activityVariant.id, challengeRowVariant.variantId),
			)
			.innerJoin(challengeRow, eq(challengeRow.id, challengeRowVariant.rowId))
			.where(eq(challengeRow.challengeId, challengeId))
			.orderBy(asc(activityVariant.sortOrder), asc(activityVariant.id)),
		db
			.select({ agentCode: challengeMember.agentCode, name: agentDisplayName })
			.from(challengeMember)
			.innerJoin(agent, eq(agent.agentCode, challengeMember.agentCode))
			.leftJoin(user, eq(user.agentCode, challengeMember.agentCode))
			.where(eq(challengeMember.challengeId, challengeId))
			.orderBy(asc(challengeMember.agentCode)),
		scoreChallenge(db, challengeId),
	]);
	const window = found[0];
	if (window === undefined || score === null) return null;
	return {
		...summaryOf(window),
		groups,
		rows: rows.map(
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
				variants: narrowed
					.filter((variant) => variant.rowId === row.id)
					.map(({ id, name }) => ({ id, name })),
				rule: { countDays: countDays ?? NO_RULE.countDays, minApi },
				client: rowClientOf({ occupationId, reachedStep, neverStep, idleDays }),
			}),
		),
		members,
		score,
	};
}

type ChallengeDraft = ComposeAs & {
	title: string;
	startDate: string;
	endDate: string;
};

export type CreateChallengeResult = { ok: true; id: string } | SeatRefusal;

/** a challenge with its window and nothing else: rows and members are added after */
export async function createChallenge(
	db: Db,
	draft: ChallengeDraft,
): Promise<CreateChallengeResult> {
	const seat = refuseSeat(draft.actor);
	if (seat) return seat;
	const id = crypto.randomUUID();
	await db.insert(challenge).values({
		id,
		title: draft.title,
		startDate: draft.startDate,
		endDate: draft.endDate,
	});
	return { ok: true, id };
}

export type UnknownChallenge = { ok: false; reason: "unknown_challenge" };

export type ChallengeWriteResult =
	| { ok: true }
	| SeatRefusal
	| UnknownChallenge;

/** a rename or delete, read back as whether any challenge held the id */
const toChallengeWrite = (touched: readonly unknown[]): ChallengeWriteResult =>
	touched.length > 0
		? { ok: true }
		: { ok: false, reason: "unknown_challenge" };

export type RenameChallenge = ComposeAs & {
	challengeId: string;
	title: string;
};

export async function renameChallenge(
	db: Db,
	rename: RenameChallenge,
): Promise<ChallengeWriteResult> {
	const seat = refuseSeat(rename.actor);
	if (seat) return seat;
	return toChallengeWrite(
		await db
			.update(challenge)
			.set({ title: rename.title })
			.where(eq(challenge.id, rename.challengeId))
			.returning({ id: challenge.id }),
	);
}

export type RescheduleChallenge = ComposeAs & {
	challengeId: string;
	startDate: string;
	endDate: string;
	/** manila's calendar day, the one a start on or before it has already begun */
	today: string;
};

export type RescheduleChallengeResult =
	| ChallengeWriteResult
	/** the challenge has begun, so days already counted would move under the members */
	| { ok: false; reason: "start_locked" }
	/** a begun challenge's new end falls before today, which would close it behind the members */
	| { ok: false; reason: "end_in_past" };

/**
 * both dates at once, so the pair is never checked against a half-moved window. a date sent back
 * unchanged is never refused, so an ended challenge still saves the window it has
 */
export async function rescheduleChallenge(
	db: Db,
	window: RescheduleChallenge,
): Promise<RescheduleChallengeResult> {
	const seat = refuseSeat(window.actor);
	if (seat) return seat;
	const notBegun = gt(challenge.startDate, window.today);
	// checked in the update rather than read first, so a second reschedule landing in between
	// can't slip a start past the lock
	const moved = await db
		.update(challenge)
		.set({ startDate: window.startDate, endDate: window.endDate })
		.where(
			and(
				eq(challenge.id, window.challengeId),
				or(eq(challenge.startDate, window.startDate), notBegun),
				window.endDate < window.today
					? or(eq(challenge.endDate, window.endDate), notBegun)
					: undefined,
			),
		)
		.returning({ id: challenge.id });
	if (moved.length > 0) return { ok: true };
	const held = await db
		.select({ startDate: challenge.startDate })
		.from(challenge)
		.where(eq(challenge.id, window.challengeId))
		.get();
	if (held === undefined) return { ok: false, reason: "unknown_challenge" };
	return held.startDate === window.startDate
		? { ok: false, reason: "end_in_past" }
		: { ok: false, reason: "start_locked" };
}

export type DeleteChallenge = ComposeAs & { challengeId: string };

/** its rows and members go with it on the foreign keys' cascade; the record it scored stays */
export async function deleteChallenge(
	db: Db,
	removal: DeleteChallenge,
): Promise<ChallengeWriteResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	return toChallengeWrite(
		await db
			.delete(challenge)
			.where(eq(challenge.id, removal.challengeId))
			.returning({ id: challenge.id }),
	);
}

export type SetChallengeGoal = ComposeAs & {
	challengeId: string;
	/** null clears it */
	goal: ChallengeGoal | null;
};

export async function setChallengeGoal(
	db: Db,
	target: SetChallengeGoal,
): Promise<ChallengeWriteResult> {
	const seat = refuseSeat(target.actor);
	if (seat) return seat;
	return toChallengeWrite(
		await db
			.update(challenge)
			.set({ goalPoints: target.goal?.points ?? null })
			.where(eq(challenge.id, target.challengeId))
			.returning({ id: challenge.id }),
	);
}

export type SetChallengePrize = ComposeAs & {
	challengeId: string;
	/** null clears it */
	prize: string | null;
};

export async function setChallengePrize(
	db: Db,
	worth: SetChallengePrize,
): Promise<ChallengeWriteResult> {
	const seat = refuseSeat(worth.actor);
	if (seat) return seat;
	return toChallengeWrite(
		await db
			.update(challenge)
			.set({ prize: worth.prize })
			.where(eq(challenge.id, worth.challengeId))
			.returning({ id: challenge.id }),
	);
}

export type SetChallengeFirstDays = ComposeAs & {
	challengeId: string;
	/** null clears it */
	days: number | null;
};

/** the one condition on the challenge rather than a row, so no row can leave it out */
export async function setChallengeFirstDays(
	db: Db,
	window: SetChallengeFirstDays,
): Promise<ChallengeWriteResult> {
	const seat = refuseSeat(window.actor);
	if (seat) return seat;
	return toChallengeWrite(
		await db
			.update(challenge)
			.set({ firstDaysFromCoded: window.days })
			.where(eq(challenge.id, window.challengeId))
			.returning({ id: challenge.id }),
	);
}

/**
 * a funnel step, or a catalogue activity narrowed to every one of its own variants named — none
 * is the whole activity
 */
export type RowBase =
	| { funnelStep: ChallengeStep }
	| { activityTypeId: string; variantIds: string[] };

/** the dials on a row. a null is no such dial; the caps are in points */
export interface RowDials {
	pointsEach: number;
	forEveryN: number | null;
	dailyCap: number | null;
	totalCap: number | null;
}

export type AddChallengeRow = ComposeAs &
	RowDials & {
		challengeId: string;
		base: RowBase;
		/** left out on a row nothing narrows */
		rule?: RowRule;
		/** left out, or null, on a row that pays for any client */
		client?: RowClient | null;
	};

export type AddChallengeRowResult =
	| { ok: true; id: string }
	| SeatRefusal
	| UnknownChallenge
	/** no activity is held under that id — a deleted one, or a funnel step's */
	| { ok: false; reason: "unknown_activity" }
	| VariantNotOnActivity
	| MinApiNotOnIssued
	| ClientNotOnClientStep
	| UnknownOccupation;

/**
 * a variant is another activity's, or the row's base is a funnel step, which has none: no
 * constraint holds the pair, and the row would pay nothing
 */
export type VariantNotOnActivity = {
	ok: false;
	reason: "variant_not_on_activity";
};

/** an api floor on a row that is not *issued*: nothing else carries an api, so it would pay nothing */
export type MinApiNotOnIssued = { ok: false; reason: "min_api_not_on_issued" };

/** a row last in the challenge's order */
export async function addChallengeRow(
	db: Db,
	draft: AddChallengeRow,
): Promise<AddChallengeRowResult> {
	const refusal =
		refuseSeat(draft.actor) ??
		(await refuseUnknownChallenge(db, draft.challengeId)) ??
		(await refuseBase(db, draft.base)) ??
		refuseMinApi(draft.base, draft.rule ?? NO_RULE) ??
		(await refuseRowClient(db, stepOf(draft.base), draft.client));
	if (refusal) return refusal;
	return { ok: true, id: await insertRow(db, draft) };
}

export type AddOnTheSpotRow = ComposeAs &
	RowDials & {
		challengeId: string;
		/** the activity to make, as the catalogue's own create takes it */
		activity: Omit<CreateActivity, "actor">;
		/**
		 * left out on a row nothing narrows. no variants and no api floor: a new activity holds no
		 * variant yet, and only *issued* carries an api
		 */
		rule?: Omit<RowRule, "minApi">;
	};

export type AddOnTheSpotRowResult =
	| { ok: true; rowId: string; activityTypeId: string }
	| SeatRefusal
	| UnknownChallenge
	/** the catalogue's own refusals, as it words them: a name the category holds, a category gone */
	| Exclude<CreateActivityResult, { ok: true }>;

/**
 * makes the activity through the catalogue's own write, so it is in the unit's catalogue and
 * loggable like any other, then adds the row on it. two writes, not a batch: the activity commits
 * first, and a row insert that then fails leaves it in the catalogue and throws. the challenge is
 * checked before anything is made, so that is a challenge deleted in between, or d1 itself failing
 */
export async function addOnTheSpotRow(
	db: Db,
	draft: AddOnTheSpotRow,
): Promise<AddOnTheSpotRowResult> {
	const refusal =
		refuseSeat(draft.actor) ??
		(await refuseUnknownChallenge(db, draft.challengeId));
	if (refusal) return refusal;
	const made = await createActivity(db, {
		...draft.activity,
		actor: draft.actor,
	});
	if (!made.ok) return made;
	const rowId = await insertRow(db, {
		...draft,
		base: { activityTypeId: made.id, variantIds: [] },
		rule: { ...NO_RULE, ...draft.rule },
	});
	return { ok: true, rowId, activityTypeId: made.id };
}

/** a row last in the challenge's order with what narrows it, in one batch; its base already checked */
async function insertRow(
	db: Db,
	draft: RowDials & {
		challengeId: string;
		base: RowBase;
		rule?: RowRule;
		client?: RowClient | null;
	},
): Promise<string> {
	const id = crypto.randomUUID();
	const { base } = draft;
	await db.batch([
		db.insert(challengeRow).values({
			id,
			challengeId: draft.challengeId,
			...("funnelStep" in base
				? { funnelStep: base.funnelStep }
				: { activityTypeId: base.activityTypeId }),
			pointsEach: draft.pointsEach,
			forEveryN: draft.forEveryN,
			dailyCap: draft.dailyCap,
			totalCap: draft.totalCap,
			sortOrder: await nextRowOrder(db, draft.challengeId),
		}),
		...narrowingOf(
			db,
			id,
			"funnelStep" in base ? [] : base.variantIds,
			draft.rule ?? NO_RULE,
		),
		...clientConditionsOf(db, id, draft.client ?? null),
	]);
	return id;
}

/**
 * the inserts holding a row's variants and rule. a rule of every default writes no rule row, and
 * the read takes a missing one as that same rule
 */
export function narrowingOf(
	db: Db,
	rowId: string,
	variantIds: readonly string[],
	rule: RowRule,
) {
	const inserts = [];
	const unique = [...new Set(variantIds)];
	if (unique.length > 0) {
		inserts.push(
			db
				.insert(challengeRowVariant)
				.values(unique.map((variantId) => ({ rowId, variantId }))),
		);
	}
	if (!isNoRule(rule)) {
		inserts.push(db.insert(challengeRowRule).values({ rowId, ...rule }));
	}
	return inserts;
}

/** conditions all off write no row, and the read takes a missing one as none */
export const clientConditionsOf = (
	db: Db,
	rowId: string,
	client: RowClient | null,
) =>
	client === null || isNoClient(client)
		? []
		: [db.insert(challengeRowClient).values({ rowId, ...client })];

const isNoRule = (rule: RowRule) =>
	rule.countDays === NO_RULE.countDays && rule.minApi === NO_RULE.minApi;

type UnknownRow = { ok: false; reason: "unknown_row" };

export type EditChallengeRow = ComposeAs &
	RowDials & {
		rowId: string;
		/** the whole set, as on the base: none is the whole activity */
		variantIds: string[];
		rule: RowRule;
		/** null clears them; left out keeps the row's own, for an editor that does not draw them */
		client?: RowClient | null;
	};

export type EditChallengeRowResult =
	| { ok: true }
	| SeatRefusal
	| UnknownRow
	| VariantNotOnActivity
	| MinApiNotOnIssued
	| ClientNotOnClientStep
	| UnknownOccupation;

/**
 * every dial, variant and condition at once, as the row editor holds them, in one batch; the base
 * is not a dial and stays
 */
export async function editChallengeRow(
	db: Db,
	edit: EditChallengeRow,
): Promise<EditChallengeRowResult> {
	const seat = refuseSeat(edit.actor);
	if (seat) return seat;
	const [base] = await db
		.select({
			funnelStep: challengeRow.funnelStep,
			activityTypeId: challengeRow.activityTypeId,
		})
		.from(challengeRow)
		.where(eq(challengeRow.id, edit.rowId));
	if (base === undefined) return { ok: false, reason: "unknown_row" };
	const refusal =
		(await refuseVariants(db, base.activityTypeId, edit.variantIds)) ??
		refuseMinApi(base, edit.rule) ??
		(await refuseRowClient(db, base.funnelStep, edit.client));
	if (refusal) return refusal;
	const { client } = edit;
	// a row deleted since the read: an insert below throws on its foreign key, and with nothing
	// to insert the batch changes nothing and still answers ok
	await db.batch([
		db
			.update(challengeRow)
			.set({
				pointsEach: edit.pointsEach,
				forEveryN: edit.forEveryN,
				dailyCap: edit.dailyCap,
				totalCap: edit.totalCap,
			})
			.where(eq(challengeRow.id, edit.rowId)),
		db
			.delete(challengeRowVariant)
			.where(eq(challengeRowVariant.rowId, edit.rowId)),
		db.delete(challengeRowRule).where(eq(challengeRowRule.rowId, edit.rowId)),
		...narrowingOf(db, edit.rowId, edit.variantIds, edit.rule),
		...(client === undefined
			? []
			: [
					db
						.delete(challengeRowClient)
						.where(eq(challengeRowClient.rowId, edit.rowId)),
					...clientConditionsOf(db, edit.rowId, client),
				]),
	]);
	return { ok: true };
}

export type DeleteChallengeRow = ComposeAs & { rowId: string };

export type DeleteChallengeRowResult = { ok: true } | SeatRefusal | UnknownRow;

export async function deleteChallengeRow(
	db: Db,
	removal: DeleteChallengeRow,
): Promise<DeleteChallengeRowResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	const gone = await db
		.delete(challengeRow)
		.where(eq(challengeRow.id, removal.rowId))
		.returning({ id: challengeRow.id });
	return gone.length > 0 ? { ok: true } : { ok: false, reason: "unknown_row" };
}

export type ReorderChallengeRows = ComposeAs & {
	challengeId: string;
	/** every row the challenge holds, each once, in the new order */
	rowIds: string[];
};

export type ReorderChallengeRowsResult =
	| { ok: true }
	| SeatRefusal
	| UnknownChallenge
	/** the ids sent are not exactly the challenge's rows — a screen read before another write */
	| { ok: false; reason: "rows_changed" };

export async function reorderChallengeRows(
	db: Db,
	order: ReorderChallengeRows,
): Promise<ReorderChallengeRowsResult> {
	const refusal =
		refuseSeat(order.actor) ??
		(await refuseUnknownChallenge(db, order.challengeId));
	if (refusal) return refusal;
	const held = await db
		.select({ id: challengeRow.id })
		.from(challengeRow)
		.where(eq(challengeRow.challengeId, order.challengeId));
	if (!isEveryHeldOnce(order.rowIds, held)) {
		return { ok: false, reason: "rows_changed" };
	}
	const [first, ...rest] = order.rowIds.map((id, sortOrder) =>
		db.update(challengeRow).set({ sortOrder }).where(eq(challengeRow.id, id)),
	);
	if (first) await db.batch([first, ...rest]);
	return { ok: true };
}

export type SetChallengeMembers = ComposeAs & {
	challengeId: string;
	/** the whole set: a code left out stops being scored */
	agentCodes: string[];
};

export type SetChallengeMembersResult =
	| { ok: true }
	| SeatRefusal
	| UnknownChallenge
	/** the codes no agent row holds, so the screen can name them */
	| { ok: false; reason: "unknown_agents"; agentCodes: string[] }
	/** a code not yet a member is tagged inactive: off new challenges until the tag comes off */
	| { ok: false; reason: "inactive_agent" };

/** two columns a row against d1's 100 bound parameters */
const MEMBERS_PER_INSERT = 50;

/** replaces the members in one batch, so no read ever sees the challenge half-emptied */
export async function setChallengeMembers(
	db: Db,
	members: SetChallengeMembers,
): Promise<SetChallengeMembersResult> {
	const refusal =
		refuseSeat(members.actor) ??
		(await refuseUnknownChallenge(db, members.challengeId));
	if (refusal) return refusal;
	const codes = [...new Set(members.agentCodes)];
	const [unit, current] =
		codes.length === 0
			? [[], []]
			: await Promise.all([
					// the unit's whole roster, filtered below: an in-list of up to 200 codes would pass
					// d1's 100 bound parameters, and one deployment holds one unit
					db
						.select({
							agentCode: agent.agentCode,
							inactiveSince: agent.inactiveSince,
						})
						.from(agent),
					db
						.select({ agentCode: challengeMember.agentCode })
						.from(challengeMember)
						.where(eq(challengeMember.challengeId, members.challengeId)),
				]);
	const submitted = new Set(codes);
	const agents = unit.filter((row) => submitted.has(row.agentCode));
	const held = new Set(agents.map((row) => row.agentCode));
	const unknown = codes.filter((code) => !held.has(code));
	if (unknown.length > 0) {
		return { ok: false, reason: "unknown_agents", agentCodes: unknown };
	}
	// the tag keeps an agent off a challenge they are not on yet; one tagged after joining stays,
	// or every later save of the set would be refused until the um dropped them
	const isMember = new Set(current.map((row) => row.agentCode));
	if (
		agents.some(
			(row) => row.inactiveSince !== null && !isMember.has(row.agentCode),
		)
	) {
		return { ok: false, reason: "inactive_agent" };
	}
	const inserts = [];
	for (let at = 0; at < codes.length; at += MEMBERS_PER_INSERT) {
		inserts.push(
			db.insert(challengeMember).values(
				codes.slice(at, at + MEMBERS_PER_INSERT).map((agentCode) => ({
					challengeId: members.challengeId,
					agentCode,
				})),
			),
		);
	}
	await db.batch([
		db
			.delete(challengeMember)
			.where(eq(challengeMember.challengeId, members.challengeId)),
		...inserts,
	]);
	return { ok: true };
}

export type AddChallengeMember = ComposeAs & {
	challengeId: string;
	agentCode: string;
	/** manila yyyy-mm-dd: a challenge ended before it takes no one */
	today: string;
};

export type AddChallengeMemberResult =
	| { ok: true }
	| SeatRefusal
	| UnknownChallenge
	| { ok: false; reason: "ended" | "unknown_agent" }
	/** the agent's termination date has passed */
	| { ok: false; reason: "delisted_agent" }
	/** the agent is tagged inactive: off new challenges until the tag comes off */
	| { ok: false; reason: "inactive_agent" };

/**
 * one agent into a challenge, leaving every other member alone: two ums adding at once both land,
 * where a whole-set write would drop the other's. already a member is a success
 */
export async function addChallengeMember(
	db: Db,
	member: AddChallengeMember,
): Promise<AddChallengeMemberResult> {
	const seat = refuseSeat(member.actor);
	if (seat) return seat;
	const [[target], [held]] = await Promise.all([
		db
			.select({ endDate: challenge.endDate })
			.from(challenge)
			.where(eq(challenge.id, member.challengeId))
			.limit(1),
		db
			.select({
				terminationDate: agent.terminationDate,
				inactiveSince: agent.inactiveSince,
			})
			.from(agent)
			.where(eq(agent.agentCode, member.agentCode))
			.limit(1),
	]);
	if (!target) return { ok: false, reason: "unknown_challenge" };
	if (target.endDate < member.today) return { ok: false, reason: "ended" };
	if (!held) return { ok: false, reason: "unknown_agent" };
	// the termination date is the last day in force, as the team screen reads it
	if (held.terminationDate !== null && held.terminationDate < member.today) {
		return { ok: false, reason: "delisted_agent" };
	}
	if (held.inactiveSince !== null)
		return { ok: false, reason: "inactive_agent" };
	await db
		.insert(challengeMember)
		.values({ challengeId: member.challengeId, agentCode: member.agentCode })
		.onConflictDoNothing();
	return { ok: true };
}

export type CreateChallengeGroup = ComposeAs & {
	challengeId: string;
	name: string;
};

export type CreateChallengeGroupResult =
	| { ok: true; id: string }
	| SeatRefusal
	| UnknownChallenge
	| DuplicateName;

/** a heading last in the challenge's order, over no rows yet */
export async function createChallengeGroup(
	db: Db,
	draft: CreateChallengeGroup,
): Promise<CreateChallengeGroupResult> {
	const refusal =
		refuseSeat(draft.actor) ??
		(await refuseUnknownChallenge(db, draft.challengeId)) ??
		(await refuseHeldGroupName(db, draft.challengeId, draft.name));
	if (refusal) return refusal;
	const id = crypto.randomUUID();
	await db.insert(challengeGroup).values({
		id,
		challengeId: draft.challengeId,
		name: draft.name,
		sortOrder: await nextGroupOrder(db, draft.challengeId),
	});
	return { ok: true, id };
}

type UnknownGroup = { ok: false; reason: "unknown_group" };

export type RenameChallengeGroup = ComposeAs & {
	groupId: string;
	name: string;
};

export type RenameChallengeGroupResult =
	| { ok: true }
	| SeatRefusal
	| UnknownGroup
	| DuplicateName;

/** the heading only: its rows point at the group, not at the name */
export async function renameChallengeGroup(
	db: Db,
	rename: RenameChallengeGroup,
): Promise<RenameChallengeGroupResult> {
	const seat = refuseSeat(rename.actor);
	if (seat) return seat;
	const [held] = await db
		.select({ challengeId: challengeGroup.challengeId })
		.from(challengeGroup)
		.where(eq(challengeGroup.id, rename.groupId));
	if (held === undefined) return { ok: false, reason: "unknown_group" };
	const clash = await refuseHeldGroupName(
		db,
		held.challengeId,
		rename.name,
		rename.groupId,
	);
	if (clash) return clash;
	await db
		.update(challengeGroup)
		.set({ name: rename.name })
		.where(eq(challengeGroup.id, rename.groupId));
	return { ok: true };
}

export type SetChallengeRowGroup = ComposeAs & {
	rowId: string;
	/** null takes the row out of any group */
	groupId: string | null;
};

export type SetChallengeRowGroupResult =
	| { ok: true }
	| SeatRefusal
	| UnknownRow
	/**
	 * no group of the row's own challenge holds the id — a deleted one, or another challenge's,
	 * which the foreign key would take and the page would never show
	 */
	| { ok: false; reason: "group_not_on_challenge" };

export async function setChallengeRowGroup(
	db: Db,
	placing: SetChallengeRowGroup,
): Promise<SetChallengeRowGroupResult> {
	const seat = refuseSeat(placing.actor);
	if (seat) return seat;
	const { groupId } = placing;
	// the group's challenge is checked in the write itself, so a group deleted since the screen
	// read it misses the guard rather than tripping the foreign key
	const changed = await db
		.update(challengeRow)
		.set({ groupId })
		.where(
			and(
				eq(challengeRow.id, placing.rowId),
				groupId === null
					? undefined
					: exists(
							db
								.select({ id: challengeGroup.id })
								.from(challengeGroup)
								.where(
									and(
										eq(challengeGroup.id, groupId),
										eq(challengeGroup.challengeId, challengeRow.challengeId),
									),
								),
						),
			),
		)
		.returning({ id: challengeRow.id });
	if (changed.length > 0) return { ok: true };
	const [row] = await db
		.select({ id: challengeRow.id })
		.from(challengeRow)
		.where(eq(challengeRow.id, placing.rowId));
	return row === undefined
		? { ok: false, reason: "unknown_row" }
		: { ok: false, reason: "group_not_on_challenge" };
}

export type DeleteChallengeGroup = ComposeAs & { groupId: string };

export type DeleteChallengeGroupResult =
	| { ok: true }
	| SeatRefusal
	| UnknownGroup;

/** the heading goes and its rows stay, ungrouped: `group_id`'s own `set null` does that */
export async function deleteChallengeGroup(
	db: Db,
	removal: DeleteChallengeGroup,
): Promise<DeleteChallengeGroupResult> {
	const seat = refuseSeat(removal.actor);
	if (seat) return seat;
	const gone = await db
		.delete(challengeGroup)
		.where(eq(challengeGroup.id, removal.groupId))
		.returning({ id: challengeGroup.id });
	return gone.length > 0
		? { ok: true }
		: { ok: false, reason: "unknown_group" };
}

export type ReorderChallengeGroups = ComposeAs & {
	challengeId: string;
	/** every group the challenge holds, each once, in the new order */
	groupIds: string[];
};

export type ReorderChallengeGroupsResult =
	| { ok: true }
	| SeatRefusal
	| UnknownChallenge
	/** the ids sent are not exactly the challenge's groups — a screen read before another write */
	| { ok: false; reason: "groups_changed" };

export async function reorderChallengeGroups(
	db: Db,
	order: ReorderChallengeGroups,
): Promise<ReorderChallengeGroupsResult> {
	const refusal =
		refuseSeat(order.actor) ??
		(await refuseUnknownChallenge(db, order.challengeId));
	if (refusal) return refusal;
	const held = await db
		.select({ id: challengeGroup.id })
		.from(challengeGroup)
		.where(eq(challengeGroup.challengeId, order.challengeId));
	if (!isEveryHeldOnce(order.groupIds, held)) {
		return { ok: false, reason: "groups_changed" };
	}
	const [first, ...rest] = order.groupIds.map((id, sortOrder) =>
		db
			.update(challengeGroup)
			.set({ sortOrder })
			.where(eq(challengeGroup.id, id)),
	);
	if (first) await db.batch([first, ...rest]);
	return { ok: true };
}

async function refuseBase(
	db: Db,
	base: RowBase,
): Promise<
	{ ok: false; reason: "unknown_activity" } | VariantNotOnActivity | undefined
> {
	if ("funnelStep" in base) return undefined;
	const [held] = await db
		.select({ id: activityType.id })
		.from(activityType)
		.where(eq(activityType.id, base.activityTypeId))
		.limit(1);
	if (held === undefined) return { ok: false, reason: "unknown_activity" };
	return refuseVariants(db, base.activityTypeId, base.variantIds);
}

/** every variant named must be the activity's own; a row with no activity takes none */
async function refuseVariants(
	db: Db,
	activityTypeId: string | null,
	variantIds: readonly string[],
): Promise<VariantNotOnActivity | undefined> {
	const unique = [...new Set(variantIds)];
	if (unique.length === 0) return undefined;
	const held =
		activityTypeId === null
			? []
			: await db
					.select({ id: activityVariant.id })
					.from(activityVariant)
					.where(
						and(
							inArray(activityVariant.id, unique),
							eq(activityVariant.activityTypeId, activityTypeId),
						),
					);
	return held.length === unique.length
		? undefined
		: { ok: false, reason: "variant_not_on_activity" };
}

const refuseMinApi = (
	base: { funnelStep: ChallengeStep | null } | { activityTypeId: string },
	rule: RowRule,
): MinApiNotOnIssued | undefined =>
	rule.minApi === null || ("funnelStep" in base && base.funnelStep === "issued")
		? undefined
		: { ok: false, reason: "min_api_not_on_issued" };

const stepOf = (base: RowBase) =>
	"funnelStep" in base ? base.funnelStep : null;

/** a new order names every id the challenge holds, each once, and nothing else */
const isEveryHeldOnce = (sent: readonly string[], held: { id: string }[]) => {
	const ids = new Set(sent);
	return (
		ids.size === sent.length &&
		ids.size === held.length &&
		held.every((one) => ids.has(one.id))
	);
};

const refuseUnknownChallenge = async (
	db: Db,
	challengeId: string,
): Promise<UnknownChallenge | undefined> =>
	(
		await db
			.select({ id: challenge.id })
			.from(challenge)
			.where(eq(challenge.id, challengeId))
			.limit(1)
	).length > 0
		? undefined
		: { ok: false, reason: "unknown_challenge" };

/** after every row already there; the first row sits at zero */
const nextRowOrder = async (db: Db, challengeId: string) =>
	((
		await db
			.select({ highest: max(challengeRow.sortOrder) })
			.from(challengeRow)
			.where(eq(challengeRow.challengeId, challengeId))
	)[0]?.highest ?? -1) + 1;

/**
 * two headings of one name on a page read as one group split in two, and a doubled submit makes
 * exactly that. no unique index holds it, so this read is the whole rule; `exceptId` lets a group
 * be renamed to its own name recapitalised
 */
const refuseHeldGroupName = async (
	db: Db,
	challengeId: string,
	name: string,
	exceptId?: string,
): Promise<DuplicateName | undefined> =>
	asDuplicate(
		await db
			.select({ id: challengeGroup.id, name: challengeGroup.name })
			.from(challengeGroup)
			.where(
				and(
					eq(challengeGroup.challengeId, challengeId),
					sameName(challengeGroup.name, name),
					exceptId === undefined ? undefined : ne(challengeGroup.id, exceptId),
				),
			)
			.limit(1),
	);

const nextGroupOrder = async (db: Db, challengeId: string) =>
	((
		await db
			.select({ highest: max(challengeGroup.sortOrder) })
			.from(challengeGroup)
			.where(eq(challengeGroup.challengeId, challengeId))
	)[0]?.highest ?? -1) + 1;
