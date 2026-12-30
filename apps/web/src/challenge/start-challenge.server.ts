import { asc, count, desc, eq, inArray } from "drizzle-orm";
import {
	type ComposeAs,
	refuseSeat,
	type SeatRefusal,
} from "@/activity/compose-writes";
import type { Db } from "@/db/client";
import {
	activityType,
	activityVariant,
	type ChallengeStep,
	challenge,
	challengeGroup,
	challengeRow,
	challengeRowClient,
	challengeRowRule,
	challengeRowVariant,
} from "@/db/schema";
import {
	type ChallengeGoal,
	clientConditionsOf,
	narrowingOf,
	type RowBase,
	type RowDials,
	summaryOf,
	type UnknownChallenge,
} from "./compose-challenge.server";
import { PRESETS, type Preset, type PresetId, type PresetRow } from "./presets";
import {
	type RowClient,
	rowClientColumns,
	rowClientOf,
} from "./row-clients.server";
import { NO_RULE, type RowRule } from "./score-challenge.server";

/** why a poster line no longer resolves: the unit deleted what it names */
export type MissingReason = "unknown_activity" | "unknown_variant";

export interface ResolvedPresetRow extends PresetRow {
	/** null while the catalogue still holds the row's activity and every variant it names */
	missing: MissingReason | null;
}

export interface ResolvedPreset extends Omit<Preset, "rows"> {
	rows: ResolvedPresetRow[];
}

/** one of the unit's own challenges, offered to start another from */
export interface EarlierChallenge {
	id: string;
	title: string;
	startDate: string;
	endDate: string;
	rowCount: number;
}

export interface PresetsRead {
	/** the three posters, each against today's catalogue */
	posters: ResolvedPreset[];
	/** every challenge the unit holds, the latest start first */
	earlier: EarlierChallenge[];
}

/** what a new challenge can start from */
export async function readPresets(db: Db): Promise<PresetsRead> {
	const [resolve, earlier] = await Promise.all([
		catalogueResolver(db),
		db
			.select({
				id: challenge.id,
				title: challenge.title,
				startDate: challenge.startDate,
				endDate: challenge.endDate,
				rowCount: count(challengeRow.id),
			})
			.from(challenge)
			.leftJoin(challengeRow, eq(challengeRow.challengeId, challenge.id))
			.groupBy(challenge.id)
			// `readChallenges`' own order, so the modal and the list agree
			.orderBy(desc(challenge.startDate), asc(challenge.id)),
	]);
	return {
		posters: PRESETS.map((preset) => ({
			...preset,
			rows: preset.rows.map((row) => ({ ...row, missing: resolve(row) })),
		})),
		earlier,
	};
}

/** reads the activities and variants the posters name, once, and answers each row against them */
async function catalogueResolver(
	db: Db,
): Promise<(row: { base: RowBase }) => MissingReason | null> {
	const named = PRESETS.flatMap((preset) => preset.rows).flatMap(({ base }) =>
		"funnelStep" in base ? [] : [base],
	);
	const [activities, variants] = await Promise.all([
		db
			.select({ id: activityType.id })
			.from(activityType)
			.where(
				inArray(
					activityType.id,
					named.map((base) => base.activityTypeId),
				),
			),
		db
			.select({
				id: activityVariant.id,
				activityTypeId: activityVariant.activityTypeId,
			})
			.from(activityVariant)
			.where(
				inArray(
					activityVariant.id,
					named.flatMap((base) => base.variantIds),
				),
			),
	]);
	const heldActivities = new Set(activities.map((one) => one.id));
	const variantOwner = new Map(
		variants.map((one) => [one.id, one.activityTypeId]),
	);
	return ({ base }) => {
		if ("funnelStep" in base) return null;
		if (!heldActivities.has(base.activityTypeId)) return "unknown_activity";
		return base.variantIds.every(
			(id) => variantOwner.get(id) === base.activityTypeId,
		)
			? null
			: "unknown_variant";
	};
}

/** where a new challenge's rows come from: one of the posters, or one of the unit's own */
export type ChallengeSource = { preset: PresetId } | { challengeId: string };

export type CreateChallengeFrom = ComposeAs & {
	source: ChallengeSource;
	title: string;
	startDate: string;
	endDate: string;
};

/** a poster line left off the new challenge, named so the screen can say which */
export interface SkippedRow {
	name: string;
	reason: MissingReason;
}

export type CreateChallengeFromResult =
	| { ok: true; id: string; skipped: SkippedRow[] }
	| SeatRefusal
	| UnknownChallenge;

/** what a new challenge copies: never a source's window or members */
interface Blueprint {
	/** the headings, in order */
	groups: string[];
	rows: (RowDials & {
		base: RowBase;
		rule: RowRule;
		client: RowClient | null;
		/** an index into `groups` */
		group: number | null;
	})[];
	goal: ChallengeGoal | null;
	prize: string | null;
	firstDaysFromCoded: number | null;
}

/**
 * a new challenge dated and titled by the um, holding the source's groups, rows, goal, prize and
 * first days in one batch, so no read sees it half-made. its members are the um's to add after
 */
export async function createChallengeFrom(
	db: Db,
	draft: CreateChallengeFrom,
): Promise<CreateChallengeFromResult> {
	const seat = refuseSeat(draft.actor);
	if (seat) return seat;
	const { source } = draft;
	const { blueprint, skipped } =
		"preset" in source
			? await presetBlueprint(db, source.preset)
			: {
					blueprint: await challengeBlueprint(db, source.challengeId),
					skipped: [],
				};
	if (blueprint === null) return { ok: false, reason: "unknown_challenge" };
	const id = crypto.randomUUID();
	const groups = blueprint.groups.map((name, sortOrder) => ({
		id: crypto.randomUUID(),
		challengeId: id,
		name,
		sortOrder,
	}));
	const rows = blueprint.rows.map((row) => ({
		...row,
		id: crypto.randomUUID(),
	}));
	await db.batch([
		db.insert(challenge).values({
			id,
			title: draft.title,
			startDate: draft.startDate,
			endDate: draft.endDate,
			goalPoints: blueprint.goal?.points ?? null,
			prize: blueprint.prize,
			firstDaysFromCoded: blueprint.firstDaysFromCoded,
		}),
		...groups.map((group) => db.insert(challengeGroup).values(group)),
		// a statement a row: at eleven columns, ten rows in one would pass d1's 100 bound parameters
		...rows.flatMap(
			({ id: rowId, base, rule, client, group, ...dials }, sortOrder) => [
				db.insert(challengeRow).values({
					id: rowId,
					challengeId: id,
					...("funnelStep" in base
						? { funnelStep: base.funnelStep }
						: { activityTypeId: base.activityTypeId }),
					...dials,
					sortOrder,
					groupId: group === null ? null : (groups[group]?.id ?? null),
				}),
				...narrowingOf(
					db,
					rowId,
					"funnelStep" in base ? [] : base.variantIds,
					rule,
				),
				...clientConditionsOf(db, rowId, client),
			],
		),
	]);
	return { ok: true, id, skipped };
}

/** a poster against today's catalogue: every row still resolving, and the ones that don't named */
async function presetBlueprint(
	db: Db,
	presetId: PresetId,
): Promise<{ blueprint: Blueprint; skipped: SkippedRow[] }> {
	const preset = PRESETS.find((one) => one.id === presetId);
	if (preset === undefined) throw new Error(`no preset ${presetId}`);
	const resolve = await catalogueResolver(db);
	const skipped: SkippedRow[] = [];
	const rows: Blueprint["rows"] = [];
	for (const { name, group, ...row } of preset.rows) {
		const missing = resolve(row);
		if (missing === null) {
			rows.push({
				...row,
				// a poster pays for any client: none of the three names who
				client: null,
				group: group === null ? null : preset.groups.indexOf(group),
			});
		} else {
			skipped.push({ name, reason: missing });
		}
	}
	return {
		blueprint: { ...preset, rows },
		skipped,
	};
}

/**
 * a challenge as composed, null when none holds the id. nothing is skipped: an activity or variant
 * a row pays for cannot be deleted under it
 */
async function challengeBlueprint(
	db: Db,
	challengeId: string,
): Promise<Blueprint | null> {
	const [found, groups, rows, narrowed] = await db.batch([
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
				pointsEach: challengeRow.pointsEach,
				forEveryN: challengeRow.forEveryN,
				dailyCap: challengeRow.dailyCap,
				totalCap: challengeRow.totalCap,
				groupId: challengeRow.groupId,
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
	]);
	const window = found[0];
	if (window === undefined) return null;
	const groupAt = new Map(groups.map((group, i) => [group.id, i]));
	const { goal, prize, firstDaysFromCoded } = summaryOf(window);
	return {
		groups: groups.map((group) => group.name),
		rows: rows.map(
			({
				id,
				funnelStep,
				activityTypeId,
				groupId,
				countDays,
				minApi,
				occupationId,
				reachedStep,
				neverStep,
				idleDays,
				...dials
			}) => ({
				...dials,
				base: baseOf(
					funnelStep,
					activityTypeId,
					narrowed
						.filter((one) => one.rowId === id)
						.map((one) => one.variantId),
				),
				rule: { countDays: countDays ?? NO_RULE.countDays, minApi },
				client: rowClientOf({ occupationId, reachedStep, neverStep, idleDays }),
				group: groupId === null ? null : (groupAt.get(groupId) ?? null),
			}),
		),
		goal,
		prize,
		firstDaysFromCoded,
	};
}

/** a stored row's base; the table's check holds exactly one of the two */
function baseOf(
	funnelStep: ChallengeStep | null,
	activityTypeId: string | null,
	variantIds: string[],
): RowBase {
	if (funnelStep !== null) return { funnelStep };
	if (activityTypeId !== null) return { activityTypeId, variantIds };
	throw new Error("a challenge row with no base");
}
