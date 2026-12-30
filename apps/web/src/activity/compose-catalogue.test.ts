import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	activityVariant,
	challenge,
	challengeRow,
	challengeRowVariant,
	type SeatRole,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { activityWriteFor, writeActivities } from "./activity.server";
import {
	addVariant,
	createActivity,
	createCategory,
	deleteActivity,
	deleteCategory,
	deleteVariant,
	readComposerCatalogue,
	renameActivity,
	renameCategory,
	renameVariant,
} from "./compose-catalogue.server";
import { PRACTICE_MEETING_WITH_A_SENIOR_AGENT } from "./funnels";
import { readLoggableActivities } from "./log-activity.server";

/**
 * one d1 for the file, migrations and nothing else — so the furnished catalogue is here and every
 * other row below was composed by a test. nothing wipes between tests, so each names its own
 * category: the unique keys are unit-wide and case-insensitive
 */
let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

/** the binding, running `before` once ahead of the first statement whose sql matches */
function beforeStatement(
	binding: D1Database,
	matches: RegExp,
	before: () => Promise<unknown>,
): D1Database {
	let pending: (() => Promise<unknown>) | undefined = before;
	const settle = async (sql: string) => {
		const run = pending;
		if (run === undefined || !matches.test(sql)) return;
		pending = undefined;
		await run();
	};
	const wrap = (statement: D1PreparedStatement, sql: string) =>
		new Proxy(statement, {
			get(target, key) {
				const value = Reflect.get(target, key);
				if (typeof value !== "function") return value;
				if (key === "bind") {
					return (...values: unknown[]) => wrap(target.bind(...values), sql);
				}
				return async (...args: unknown[]) => {
					await settle(sql);
					return value.apply(target, args);
				};
			},
		});
	return new Proxy(binding, {
		get(target, key) {
			const value = Reflect.get(target, key);
			if (key === "prepare") {
				return (sql: string) => wrap(target.prepare(sql), sql);
			}
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
}

/** every write takes the seat that asked; the um is the one composing unless a test says otherwise */
const asUm = { actor: "um" } as const;

describe("the um composes the catalogue", () => {
	it("puts a new category, activity and variant in the agent's own picker", async () => {
		const category = await createCategory(db, {
			...asUm,
			name: "Community work",
		});
		if (!category.ok) throw new Error(category.reason);
		const activity = await createActivity(db, {
			...asUm,
			categoryId: category.id,
			name: "Barangay talk",
			recordedBy: "agent",
		});
		if (!activity.ok) throw new Error(activity.reason);
		const variant = await addVariant(db, {
			...asUm,
			activityTypeId: activity.id,
			name: "school",
		});
		if (!variant.ok) throw new Error(variant.reason);

		const offered = await readLoggableActivities(db);

		expect(offered.find((group) => group.id === category.id)).toEqual({
			id: category.id,
			name: "Community work",
			activities: [
				{
					id: activity.id,
					name: "Barangay talk",
					recordedBy: "agent",
					defaultPoints: null,
					axes: [
						{
							axis: null,
							variants: [
								{ id: variant.id, name: "school", defaultPoints: null },
							],
						},
					],
				},
			],
		});
	});
});

describe("the seat rule", () => {
	/**
	 * every write the composer has, each named against rows this seat composed for itself — so the
	 * only thing any of them can refuse is the seat, and no test disturbs the furnished catalogue
	 */
	const everyWrite = async (actor: SeatRole) => {
		const group = await createCategory(db, {
			actor: "um",
			name: `What ${actor} may compose`,
		});
		if (!group.ok) throw new Error(group.reason);
		const activity = await createActivity(db, {
			actor: "um",
			categoryId: group.id,
			name: "Leaflet",
			recordedBy: "agent",
		});
		if (!activity.ok) throw new Error(activity.reason);
		const variant = await addVariant(db, {
			actor: "um",
			activityTypeId: activity.id,
			name: "church",
		});
		if (!variant.ok) throw new Error(variant.reason);
		const categoryId = group.id;
		const activityTypeId = activity.id;
		const variantId = variant.id;
		const outcomes = [];
		// in order, not in parallel: a delete and a rename of the same row race each other
		for (const write of [
			() => createCategory(db, { actor, name: `A ${actor}'s own idea` }),
			() =>
				createActivity(db, {
					actor,
					categoryId,
					name: "Poster",
					recordedBy: "unit",
				}),
			() => addVariant(db, { actor, activityTypeId, name: "night market" }),
			() =>
				renameCategory(db, { actor, categoryId, name: `Renamed by ${actor}` }),
			() => renameActivity(db, { actor, activityTypeId, name: "Handbill" }),
			() => renameVariant(db, { actor, variantId, name: "chapel" }),
			() => deleteVariant(db, { actor, variantId }),
			() => deleteActivity(db, { actor, activityTypeId }),
			() => deleteCategory(db, { actor, categoryId }),
		]) {
			outcomes.push(await write());
		}
		return outcomes;
	};

	it("refuses an agent every write, endpoint or no endpoint", async () => {
		const outcomes = await everyWrite("agent");

		expect(outcomes).toEqual(
			Array.from({ length: 9 }, () => ({ ok: false, reason: "agent_seat" })),
		);
	});

	it("refuses the admin none of them", async () => {
		const outcomes = await everyWrite("admin");

		expect(
			outcomes.filter(
				(outcome) => !outcome.ok && outcome.reason === "agent_seat",
			),
		).toEqual([]);
	});
});

describe("one category name, however the um capitalised it", () => {
	it("refuses a create in other capitals, naming the category holding it", async () => {
		const held = await createCategory(db, { ...asUm, name: "Referrals" });
		if (!held.ok) throw new Error(held.reason);

		await expect(
			createCategory(db, { ...asUm, name: "REFERRALS" }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: "Referrals" },
		});
	});

	it("refuses a rename onto another category's name in other capitals", async () => {
		const held = await createCategory(db, { ...asUm, name: "Seminars" });
		const moving = await createCategory(db, { ...asUm, name: "Road shows" });
		if (!held.ok || !moving.ok) throw new Error("expected two categories");

		await expect(
			renameCategory(db, { ...asUm, categoryId: moving.id, name: "seminars" }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: "Seminars" },
		});
	});

	it("lets a category recapitalise its own name", async () => {
		const own = await createCategory(db, { ...asUm, name: "Door to door" });
		if (!own.ok) throw new Error(own.reason);

		await expect(
			renameCategory(db, {
				...asUm,
				categoryId: own.id,
				name: "Door To Door",
			}),
		).resolves.toEqual({ ok: true });
	});

	it("refuses a rename of a category no row holds", async () => {
		await expect(
			renameCategory(db, { ...asUm, categoryId: "sales", name: "Sales" }),
		).resolves.toEqual({ ok: false, reason: "unknown_category" });
	});
});

describe("one activity name inside one category", () => {
	it("refuses a second activity under the same name in other capitals", async () => {
		const group = await createCategory(db, { ...asUm, name: "Follow ups" });
		if (!group.ok) throw new Error(group.reason);
		const held = await createActivity(db, {
			...asUm,
			categoryId: group.id,
			name: "Text blast",
			recordedBy: "agent",
		});
		if (!held.ok) throw new Error(held.reason);

		await expect(
			createActivity(db, {
				...asUm,
				categoryId: group.id,
				name: "TEXT BLAST",
				recordedBy: "agent",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: "Text blast" },
		});
	});

	it("takes the same name in a second category", async () => {
		const [one, other] = await Promise.all([
			createCategory(db, { ...asUm, name: "Morning huddle" }),
			createCategory(db, { ...asUm, name: "Evening huddle" }),
		]);
		if (!one.ok || !other.ok) throw new Error("expected two categories");
		const first = await createActivity(db, {
			...asUm,
			categoryId: one.id,
			name: "Briefing",
			recordedBy: "unit",
		});
		if (!first.ok) throw new Error(first.reason);

		await expect(
			createActivity(db, {
				...asUm,
				categoryId: other.id,
				name: "briefing",
				recordedBy: "unit",
			}),
		).resolves.toMatchObject({ ok: true });
	});

	it("refuses a rename onto a sibling's name, and takes its own recapitalisation", async () => {
		const group = await createCategory(db, { ...asUm, name: "Renewals" });
		if (!group.ok) throw new Error(group.reason);
		const inside = (name: string) =>
			createActivity(db, {
				...asUm,
				categoryId: group.id,
				name,
				recordedBy: "agent",
			});
		const [held, moving] = await Promise.all([inside("Call"), inside("Visit")]);
		if (!held.ok || !moving.ok) throw new Error("expected two activities");

		await expect(
			renameActivity(db, {
				...asUm,
				activityTypeId: moving.id,
				name: "CALL",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: "Call" },
		});
		await expect(
			renameActivity(db, { ...asUm, activityTypeId: moving.id, name: "VISIT" }),
		).resolves.toEqual({ ok: true });
	});

	it("refuses a create inside a category no row holds", async () => {
		await expect(
			createActivity(db, {
				...asUm,
				categoryId: "recruitment",
				name: "Paid MTM",
				recordedBy: "unit",
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_category" });
	});
});

describe("one variant name per question an activity asks", () => {
	/** an activity of this test's own, since the variant rule is per activity */
	const anActivity = async (name: string) => {
		const group = await createCategory(db, { ...asUm, name });
		if (!group.ok) throw new Error(group.reason);
		const activity = await createActivity(db, {
			...asUm,
			categoryId: group.id,
			name: "Post",
			recordedBy: "agent",
		});
		if (!activity.ok) throw new Error(activity.reason);
		return activity.id;
	};

	it("refuses a second variant under the same name on one question", async () => {
		const activityTypeId = await anActivity("Socials");
		const held = await addVariant(db, {
			...asUm,
			activityTypeId,
			axis: "where",
			name: "MyDay",
		});
		if (!held.ok) throw new Error(held.reason);

		await expect(
			addVariant(db, {
				...asUm,
				activityTypeId,
				axis: "where",
				name: "myday",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: "MyDay" },
		});
	});

	it("takes the same name on a second question of the same activity", async () => {
		const activityTypeId = await anActivity("Boards");
		const where = await addVariant(db, {
			...asUm,
			activityTypeId,
			axis: "where",
			name: "hiring",
		});
		if (!where.ok) throw new Error(where.reason);

		await expect(
			addVariant(db, {
				...asUm,
				activityTypeId,
				axis: "what for",
				name: "hiring",
			}),
		).resolves.toMatchObject({ ok: true });
	});

	it("treats the activity's single question as a question of its own", async () => {
		const activityTypeId = await anActivity("Flyers");
		const named = await addVariant(db, {
			...asUm,
			activityTypeId,
			axis: "where",
			name: "market",
		});
		if (!named.ok) throw new Error(named.reason);

		const alone = await addVariant(db, {
			...asUm,
			activityTypeId,
			name: "market",
		});

		expect(alone).toMatchObject({ ok: true });
		await expect(
			addVariant(db, { ...asUm, activityTypeId, name: "MARKET" }),
		).resolves.toMatchObject({ reason: "duplicate_name" });
	});

	it("files a question typed in other capitals under the one already asked", async () => {
		const activityTypeId = await anActivity("Handouts");
		const held = await addVariant(db, {
			...asUm,
			activityTypeId,
			axis: "what for",
			name: "branding",
		});
		if (!held.ok) throw new Error(held.reason);

		const joined = await addVariant(db, {
			...asUm,
			activityTypeId,
			axis: "What For",
			name: "gratitude",
		});

		expect(joined).toMatchObject({ ok: true });
		const [category] = (await readLoggableActivities(db)).filter(
			(group) => group.name === "Handouts",
		);
		expect(category?.activities[0]?.axes).toEqual([
			{
				axis: "what for",
				variants: [
					{ id: held.id, name: "branding", defaultPoints: null },
					{
						id: joined.ok ? joined.id : "",
						name: "gratitude",
						defaultPoints: null,
					},
				],
			},
		]);
	});

	it("keeps a later variant in the question it answers, not in a second copy of it", async () => {
		const activityTypeId = await anActivity("Billboards");
		const add = (axis: string, name: string) =>
			addVariant(db, { ...asUm, activityTypeId, axis, name });
		for (const [axis, name] of [
			["where", "FB wall"],
			["what for", "branding"],
		] as const) {
			const made = await add(axis, name);
			if (!made.ok) throw new Error(made.reason);
		}

		const later = await add("where", "Instagram");
		if (!later.ok) throw new Error(later.reason);

		const group = (await readLoggableActivities(db)).find(
			(one) => one.name === "Billboards",
		);
		expect(group?.activities[0]?.axes.map((one) => one.axis)).toEqual([
			"where",
			"what for",
		]);
		expect(group?.activities[0]?.axes[0]?.variants.at(-1)).toEqual({
			id: later.id,
			name: "Instagram",
			defaultPoints: null,
		});
	});

	it("refuses a variant on an activity no row holds", async () => {
		await expect(
			addVariant(db, {
				...asUm,
				activityTypeId: "presented",
				name: "over coffee",
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_activity" });
	});
});

describe("deleting a category", () => {
	/** a category with `names` inside it, which is what makes a delete refusable */
	const holding = async (name: string, names: readonly string[]) => {
		const group = await createCategory(db, { ...asUm, name });
		if (!group.ok) throw new Error(group.reason);
		const activities: string[] = [];
		for (const activityName of names) {
			const made = await createActivity(db, {
				...asUm,
				categoryId: group.id,
				name: activityName,
				recordedBy: "agent",
			});
			if (!made.ok) throw new Error(made.reason);
			activities.push(made.id);
		}
		return { id: group.id, activities };
	};

	const categoryIdsOf = async (activityIds: readonly string[]) => {
		const catalogue = await readLoggableActivities(db);
		return activityIds.map(
			(id) =>
				catalogue.find((group) =>
					group.activities.some((offer) => offer.id === id),
				)?.id ?? null,
		);
	};

	it("takes an empty category off", async () => {
		const empty = await createCategory(db, { ...asUm, name: "Empty shelf" });
		if (!empty.ok) throw new Error(empty.reason);

		await expect(
			deleteCategory(db, { ...asUm, categoryId: empty.id }),
		).resolves.toEqual({ ok: true, movedActivityCount: 0 });
		expect(
			(await readLoggableActivities(db)).some((group) => group.id === empty.id),
		).toBe(false);
	});

	it("refuses one holding activities, with the count the screen words", async () => {
		const held = await holding("Client care", [
			"Birthday greeting",
			"Check in",
		]);

		await expect(
			deleteCategory(db, { ...asUm, categoryId: held.id }),
		).resolves.toEqual({
			ok: false,
			reason: "category_in_use",
			activityCount: 2,
		});
	});

	it("moves every activity to the offered destination, then deletes", async () => {
		const held = await holding("Cold calls", ["Dial list", "Voicemail"]);
		const destination = await createCategory(db, { ...asUm, name: "Phone" });
		if (!destination.ok) throw new Error(destination.reason);

		await expect(
			deleteCategory(db, {
				...asUm,
				categoryId: held.id,
				moveTo: destination.id,
			}),
		).resolves.toEqual({ ok: true, movedActivityCount: 2 });
		expect(await categoryIdsOf(held.activities)).toEqual([
			destination.id,
			destination.id,
		]);
		expect(
			(await readLoggableActivities(db)).some((group) => group.id === held.id),
		).toBe(false);
	});

	it("refuses a move into the category being deleted", async () => {
		const held = await holding("Circular", ["Nowhere to go"]);

		await expect(
			deleteCategory(db, { ...asUm, categoryId: held.id, moveTo: held.id }),
		).resolves.toEqual({ ok: false, reason: "move_into_deleted" });
	});

	it("refuses a move that would collide with a name the destination holds", async () => {
		const held = await holding("Old walk ins", ["Mall booth"]);
		const destination = await holding("New walk ins", ["MALL BOOTH"]);

		await expect(
			deleteCategory(db, {
				...asUm,
				categoryId: held.id,
				moveTo: destination.id,
			}),
		).resolves.toEqual({
			ok: false,
			reason: "move_name_clash",
			clashes: [
				{
					id: held.activities[0],
					name: "Mall booth",
					heldId: destination.activities[0],
					heldName: "MALL BOOTH",
				},
			],
		});
		expect(await categoryIdsOf(held.activities)).toEqual([held.id]);
	});

	it("refuses a move to a category no row holds", async () => {
		const held = await holding("Lost and found", ["Anything"]);

		await expect(
			deleteCategory(db, { ...asUm, categoryId: held.id, moveTo: "sales" }),
		).resolves.toEqual({ ok: false, reason: "unknown_move_destination" });
	});
});

describe("deleting an activity", () => {
	/** an activity of its own, with the variants it asks about */
	const composed = async (name: string, variants: readonly string[]) => {
		const group = await createCategory(db, { ...asUm, name });
		if (!group.ok) throw new Error(group.reason);
		const activity = await createActivity(db, {
			...asUm,
			categoryId: group.id,
			name: "Drop by",
			recordedBy: "agent",
		});
		if (!activity.ok) throw new Error(activity.reason);
		for (const variantName of variants) {
			const made = await addVariant(db, {
				...asUm,
				activityTypeId: activity.id,
				name: variantName,
			});
			if (!made.ok) throw new Error(made.reason);
		}
		return activity.id;
	};

	const variantsOf = (activityTypeId: string) =>
		db
			.select({ id: activityVariant.id })
			.from(activityVariant)
			.where(eq(activityVariant.activityTypeId, activityTypeId));

	it("refuses one with events logged against it, with its count", async () => {
		const activityTypeId = await composed("Prospecting", ["walk in"]);
		await writeActivities(
			db,
			["A-DEL-1", "A-DEL-2"].map((agentCode) =>
				activityWriteFor({
					agentCode,
					date: "2026-09-12",
					recordedBy: "agent",
					what: { activityTypeId },
				}),
			),
		);

		await expect(
			deleteActivity(db, { ...asUm, activityTypeId }),
		).resolves.toEqual({
			ok: false,
			reason: "activity_in_use",
			loggedCount: 2,
		});
	});

	it("takes one with no events off, and its variants with it", async () => {
		const activityTypeId = await composed("Housekeeping", ["filing", "sweep"]);
		expect(await variantsOf(activityTypeId)).toHaveLength(2);

		await expect(
			deleteActivity(db, { ...asUm, activityTypeId }),
		).resolves.toEqual({ ok: true });
		expect(await variantsOf(activityTypeId)).toEqual([]);
		expect(
			(await readLoggableActivities(db)).some((group) =>
				group.activities.some((offer) => offer.id === activityTypeId),
			),
		).toBe(false);
	});

	/** a challenge of its own paying for each base given, one row apiece */
	const payFor = async (
		id: string,
		bases: readonly { activityTypeId: string; variantId?: string }[],
	) => {
		await db.insert(challenge).values({
			id,
			title: id,
			startDate: "2026-04-01",
			endDate: "2026-04-30",
		});
		await db.insert(challengeRow).values(
			bases.map((base, i) => ({
				...base,
				id: `${id}-row-${i}`,
				challengeId: id,
				pointsEach: 5,
				sortOrder: i,
			})),
		);
	};

	it("refuses one a challenge pays for, with how many challenges do", async () => {
		const activityTypeId = await composed("Outreach", ["door to door"]);
		const [variant] = await variantsOf(activityTypeId);
		if (!variant) throw new Error("expected a variant");
		await payFor("pays-outreach", [
			{ activityTypeId },
			{ activityTypeId, variantId: variant.id },
		]);
		await payFor("pays-door-to-door", [
			{ activityTypeId, variantId: variant.id },
		]);

		await expect(
			deleteActivity(db, { ...asUm, activityTypeId }),
		).resolves.toEqual({
			ok: false,
			reason: "activity_in_challenge",
			challengeCount: 2,
		});
		expect(await variantsOf(activityTypeId)).toHaveLength(1);
	});

	it("refuses a funnel step, whose id names no activity at all", async () => {
		await expect(
			deleteActivity(db, { ...asUm, activityTypeId: "submitted" }),
		).resolves.toEqual({ ok: false, reason: "unknown_activity" });
	});
});

/** an activity of the test's own, with one variant per `[axis, name]` given, returning their ids */
const withVariants = async (
	categoryName: string,
	variants: readonly (readonly [string | undefined, string])[],
) => {
	const group = await createCategory(db, { ...asUm, name: categoryName });
	if (!group.ok) throw new Error(group.reason);
	const activity = await createActivity(db, {
		...asUm,
		categoryId: group.id,
		name: "Post",
		recordedBy: "agent",
	});
	if (!activity.ok) throw new Error(activity.reason);
	const ids: string[] = [];
	for (const [axis, name] of variants) {
		const made = await addVariant(db, {
			...asUm,
			activityTypeId: activity.id,
			axis,
			name,
		});
		if (!made.ok) throw new Error(made.reason);
		ids.push(made.id);
	}
	return { activityTypeId: activity.id, variantIds: ids };
};

const variantNamed = async (variantId: string) =>
	(
		await db
			.select({ name: activityVariant.name })
			.from(activityVariant)
			.where(eq(activityVariant.id, variantId))
	)[0]?.name;

describe("renaming a variant", () => {
	it("takes the new name", async () => {
		const {
			variantIds: [variantId],
		} = await withVariants("Rename a variant", [[undefined, "flyer"]]);
		if (!variantId) throw new Error("expected a variant");

		await expect(
			renameVariant(db, { ...asUm, variantId, name: "Leaflet" }),
		).resolves.toEqual({ ok: true });
		expect(await variantNamed(variantId)).toBe("Leaflet");
	});

	it("refuses a sibling's name on the same question, and takes its own recapitalisation", async () => {
		const {
			variantIds: [held, moving],
		} = await withVariants("Rename onto a sibling", [
			["where", "MyDay"],
			["where", "feed"],
		]);
		if (!held || !moving) throw new Error("expected two variants");

		await expect(
			renameVariant(db, { ...asUm, variantId: moving, name: "myday" }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held, name: "MyDay" },
		});
		await expect(
			renameVariant(db, { ...asUm, variantId: held, name: "MYDAY" }),
		).resolves.toEqual({ ok: true });
		expect(await variantNamed(moving)).toBe("feed");
	});

	it("takes a name the activity holds on a second question", async () => {
		const {
			variantIds: [, moving],
		} = await withVariants("Rename across questions", [
			["where", "office"],
			["what for", "recruit"],
		]);
		if (!moving) throw new Error("expected two variants");

		await expect(
			renameVariant(db, { ...asUm, variantId: moving, name: "Office" }),
		).resolves.toEqual({ ok: true });
	});

	it("refuses a variant no row holds", async () => {
		await expect(
			renameVariant(db, { ...asUm, variantId: "no-such", name: "Anything" }),
		).resolves.toEqual({ ok: false, reason: "unknown_variant" });
	});
});

describe("deleting a variant", () => {
	it("takes an unused one off and leaves its siblings", async () => {
		const {
			variantIds: [kept, removed],
		} = await withVariants("Delete an unused variant", [
			[undefined, "mall"],
			[undefined, "market"],
		]);
		if (!kept || !removed) throw new Error("expected two variants");

		await expect(
			deleteVariant(db, { ...asUm, variantId: removed }),
		).resolves.toEqual({ ok: true });
		expect(await variantNamed(removed)).toBeUndefined();
		expect(await variantNamed(kept)).toBe("mall");
	});

	it("refuses the practice meeting's senior-agent variant, which helper credit hangs off", async () => {
		await expect(
			deleteVariant(db, {
				...asUm,
				variantId: PRACTICE_MEETING_WITH_A_SENIOR_AGENT,
			}),
		).resolves.toEqual({ ok: false, reason: "built_in" });
		expect(await variantNamed(PRACTICE_MEETING_WITH_A_SENIOR_AGENT)).toBe(
			"with a senior agent",
		);
	});

	it("refuses one logged events carry, with their count", async () => {
		const {
			activityTypeId,
			variantIds: [carried, other],
		} = await withVariants("Delete a logged variant", [
			[undefined, "church"],
			[undefined, "school"],
		]);
		if (!carried || !other) throw new Error("expected two variants");
		await writeActivities(db, [
			...["A-VAR-1", "A-VAR-2"].map((agentCode) =>
				activityWriteFor({
					agentCode,
					date: "2026-09-12",
					recordedBy: "agent",
					what: { activityTypeId, variantIds: [carried] },
				}),
			),
			activityWriteFor({
				agentCode: "A-VAR-3",
				date: "2026-09-12",
				recordedBy: "agent",
				what: { activityTypeId, variantIds: [other] },
			}),
		]);

		await expect(
			deleteVariant(db, { ...asUm, variantId: carried }),
		).resolves.toEqual({ ok: false, reason: "variant_in_use", loggedCount: 2 });
		expect(await variantNamed(carried)).toBe("church");
	});

	it("refuses one an event is logged with between its checks and its delete, rather than failing", async () => {
		const {
			activityTypeId,
			variantIds: [raced],
		} = await withVariants("Delete a variant logged mid-delete", [
			[undefined, "harbour"],
		]);
		if (!raced) throw new Error("expected a variant");
		// the log lands the moment the delete reaches d1, after anything read ahead of it
		const racing = createDb(
			beforeStatement(d1.d1, /^delete from "activity_variant"/, () =>
				writeActivities(db, [
					activityWriteFor({
						agentCode: "A-VAR-RACE",
						date: "2026-09-12",
						recordedBy: "agent",
						what: { activityTypeId, variantIds: [raced] },
					}),
				]),
			),
		);

		await expect(
			deleteVariant(racing, { ...asUm, variantId: raced }),
		).resolves.toEqual({ ok: false, reason: "variant_in_use", loggedCount: 1 });
		expect(await variantNamed(raced)).toBe("harbour");
	});

	it("refuses one a challenge row narrows to, with how many challenges do", async () => {
		const {
			activityTypeId,
			variantIds: [narrowed, other],
		} = await withVariants("Delete a paid variant", [
			["where", "plaza"],
			["what for", "recruit"],
		]);
		if (!narrowed || !other) throw new Error("expected two variants");
		const rows = [
			{ challengeId: "pays-plaza", variants: [narrowed, other] },
			{ challengeId: "pays-plaza", variants: [narrowed] },
			{ challengeId: "pays-plaza-too", variants: [narrowed] },
			{ challengeId: "pays-recruit", variants: [other] },
		];
		await db.insert(challenge).values(
			[...new Set(rows.map((row) => row.challengeId))].map((id) => ({
				id,
				title: id,
				startDate: "2026-04-01",
				endDate: "2026-04-30",
			})),
		);
		await db.insert(challengeRow).values(
			rows.map((row, i) => ({
				id: `variant-row-${i}`,
				challengeId: row.challengeId,
				activityTypeId,
				pointsEach: 5,
				sortOrder: i,
			})),
		);
		await db.insert(challengeRowVariant).values(
			rows.flatMap((row, i) =>
				row.variants.map((variantId) => ({
					rowId: `variant-row-${i}`,
					variantId,
				})),
			),
		);

		await expect(
			deleteVariant(db, { ...asUm, variantId: narrowed }),
		).resolves.toEqual({
			ok: false,
			reason: "variant_in_challenge",
			challengeCount: 2,
		});
		expect(await variantNamed(narrowed)).toBe("plaza");
	});

	it("refuses a variant no row holds", async () => {
		await expect(
			deleteVariant(db, { ...asUm, variantId: "no-such" }),
		).resolves.toEqual({ ok: false, reason: "unknown_variant" });
	});
});

describe("the composer's own read", () => {
	it("carries both counts and who logs each activity", async () => {
		const group = await createCategory(db, { ...asUm, name: "Unit events" });
		if (!group.ok) throw new Error(group.reason);
		const logged = await createActivity(db, {
			...asUm,
			categoryId: group.id,
			name: "Convention",
			recordedBy: "unit",
		});
		const quiet = await createActivity(db, {
			...asUm,
			categoryId: group.id,
			name: "Anniversary",
			recordedBy: "unit",
		});
		if (!logged.ok || !quiet.ok) throw new Error("expected two activities");
		const variant = await addVariant(db, {
			...asUm,
			activityTypeId: logged.id,
			name: "regional",
		});
		if (!variant.ok) throw new Error(variant.reason);
		await writeActivities(db, [
			activityWriteFor({
				agentCode: "A-READ-1",
				date: "2026-09-12",
				recordedBy: "unit",
				what: { activityTypeId: logged.id },
			}),
		]);

		const read = await readComposerCatalogue(db);

		expect(read.find((one) => one.id === group.id)).toEqual({
			id: group.id,
			name: "Unit events",
			activityCount: 2,
			activities: [
				{
					id: logged.id,
					name: "Convention",
					recordedBy: "unit",
					defaultPoints: null,
					loggedCount: 1,
					axes: [
						{
							axis: null,
							variants: [
								{ id: variant.id, name: "regional", defaultPoints: null },
							],
						},
					],
				},
				{
					id: quiet.id,
					name: "Anniversary",
					recordedBy: "unit",
					defaultPoints: null,
					loggedCount: 0,
					axes: [],
				},
			],
		});
	});

	it("keeps an empty category, which is still the um's to rename or delete", async () => {
		const empty = await createCategory(db, { ...asUm, name: "Nothing yet" });
		if (!empty.ok) throw new Error(empty.reason);

		expect(
			(await readComposerCatalogue(db)).find((one) => one.id === empty.id),
		).toEqual({
			id: empty.id,
			name: "Nothing yet",
			activityCount: 0,
			activities: [],
		});
	});
});
