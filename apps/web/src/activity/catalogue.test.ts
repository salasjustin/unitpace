import { eq, isNotNull, isNull } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { activityType, activityVariant } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readCatalogue, readOccupations } from "./catalogue.server";
import { BUILT_IN_FUNNELS } from "./funnels";

/**
 * the harness applies every migration and nothing else, which is the fresh deployment this asserts
 * against: no demo seed runs here, so every row below came out of the migrations
 * (plan/activity-record/brief.md §A fresh deployment starts furnished)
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

/** the catalogue as plan/activity-record/activities.md spells it, verbatim and in its order */
const FURNISHED = [
	{
		name: "Advertisement",
		activities: [
			{
				name: "Post",
				recordedBy: "agent",
				axes: [
					{
						axis: "where",
						variants: [
							"FB wall",
							"FB story",
							"MyDay",
							"Instagram",
							"hiring groups",
							"other",
						],
					},
					{ axis: "what for", variants: ["branding", "hiring", "gratitude"] },
				],
			},
			{
				name: "Booth",
				recordedBy: "agent",
				axes: [
					{ axis: null, variants: ["table top", "Finsem", "sales booth"] },
				],
			},
			{
				name: "Networking",
				recordedBy: "agent",
				axes: [
					{
						axis: null,
						variants: [
							"socialising to expand the network",
							"added new friends",
						],
					},
				],
			},
		],
	},
	{
		name: "Productivity",
		activities: [
			{
				name: "Attend",
				recordedBy: "unit",
				axes: [
					{
						axis: null,
						variants: [
							"rookie training 1",
							"rookie training 2",
							"rookie training 3",
							"KASH session",
							"business mastery",
							"unit or branch meeting",
							"career orientation",
						],
					},
					// a tick rather than one of the seven above it, and a per-attendee one: the um
					// ticks it for whoever shared (activities.md §Productivity)
					{ axis: "what else", variants: ["shared my learnings"] },
				],
			},
			{
				name: "Unit GC",
				recordedBy: "unit",
				axes: [
					{
						axis: null,
						variants: [
							"morning huddle",
							"quote thread",
							"question thread",
							"sharing",
						],
					},
				],
			},
			{
				name: "Practice meeting",
				recordedBy: "agent",
				axes: [
					{ axis: null, variants: ["with the UM", "with a senior agent"] },
				],
			},
			{
				name: "Follow-up",
				recordedBy: "agent",
				axes: [{ axis: null, variants: ["for selling", "for recruitment"] }],
			},
			{ name: "Client servicing", recordedBy: "agent", axes: [] },
		],
	},
	{
		name: "Isolated",
		activities: [
			{
				name: "PRISM / Pruforce setup",
				recordedBy: "agent",
				axes: [{ axis: null, variants: ["encoded my own policy"] }],
			},
			{
				name: "Prospect list",
				recordedBy: "agent",
				axes: [{ axis: null, variants: ["clients", "recruits"] }],
			},
		],
	},
];

/** the same shape with every id dropped, so the assertion is about the names and nothing else */
const named = (catalogue: Awaited<ReturnType<typeof readCatalogue>>) =>
	catalogue.map((category) => ({
		name: category.name,
		activities: category.activities.map((activity) => ({
			name: activity.name,
			recordedBy: activity.recordedBy,
			axes: activity.axes.map((axis) => ({
				axis: axis.axis,
				variants: axis.variants.map((variant) => variant.name),
			})),
		})),
	}));

it("furnishes every category, activity and variant activities.md names, each with who records it", async () => {
	expect(named(await readCatalogue(db))).toEqual(FURNISHED);
});

/** plan/activity-record/brief.md §A fresh deployment starts furnished, in its order */
const STARTER_OCCUPATIONS = [
	"doctor",
	"nurse",
	"teacher",
	"engineer",
	"IT professional",
	"accountant",
	"lawyer",
	"government employee",
	"police or military",
	"OFW",
	"seafarer",
	"BPO or call centre",
	"business owner",
	"sales",
	"driver",
	"farmer",
	"student",
	"retired",
];

it("furnishes the starter occupation list", async () => {
	expect((await readOccupations(db)).map((row) => row.name)).toEqual(
		STARTER_OCCUPATIONS,
	);
});

it("keeps every built-in funnel step out of the composable catalogue", async () => {
	const steps = BUILT_IN_FUNNELS.flatMap((funnel) => funnel.steps);
	// the two a catalogue would most plausibly grow back as activities: a client's move, and the import's
	expect(steps.map((step) => step.name)).toEqual(
		expect.arrayContaining(["Presented", "Coding"]),
	);

	const composable = new Set(
		(await readCatalogue(db)).flatMap((category) => [
			category.id,
			category.name,
			...category.activities.flatMap((activity) => [
				activity.id,
				activity.name,
			]),
		]),
	);

	expect(
		steps
			.filter((step) => composable.has(step.id) || composable.has(step.name))
			.map((step) => step.name),
	).toEqual([]);
});

/**
 * the unit's points grid (store notes/frames/s0514.jpg), mapped by activities.md §Where this list
 * came from. post is priced on what it was for, never on where it went up
 */
const PRICED_VARIANTS = [
	{ id: "booth-table-top", defaultPoints: 20 },
	{ id: "booth-finsem", defaultPoints: 5 },
	{ id: "networking-socialising", defaultPoints: 10 },
	{ id: "post-for-branding", defaultPoints: 5 },
	{ id: "post-for-hiring", defaultPoints: 5 },
];

it("prices the five variants the unit's grid prices", async () => {
	const priced = await db
		.select({
			id: activityVariant.id,
			defaultPoints: activityVariant.defaultPoints,
		})
		.from(activityVariant)
		.where(isNotNull(activityVariant.defaultPoints));

	expect(priced).toEqual(expect.arrayContaining(PRICED_VARIANTS));
	expect(priced).toHaveLength(PRICED_VARIANTS.length);
});

it("prices client servicing on the activity, since it has no variant to carry one", async () => {
	const priced = await db
		.select({ id: activityType.id, defaultPoints: activityType.defaultPoints })
		.from(activityType)
		.where(isNotNull(activityType.defaultPoints));
	const variants = await db
		.select({ id: activityVariant.id })
		.from(activityVariant)
		.where(eq(activityVariant.activityTypeId, "client-servicing"));

	expect(priced).toEqual([{ id: "client-servicing", defaultPoints: 10 }]);
	expect(variants).toEqual([]);
});

it("leaves an unpriced variant null rather than worth 0", async () => {
	const [fbWall] = await db
		.select({ defaultPoints: activityVariant.defaultPoints })
		.from(activityVariant)
		.where(eq(activityVariant.id, "post-where-fb-wall"));

	expect(fbWall).toEqual({ defaultPoints: null });
});

it("leaves every other variant and activity unpriced", async () => {
	const variants = await db
		.select({ id: activityVariant.id })
		.from(activityVariant);
	const unpricedVariants = await db
		.select({ id: activityVariant.id })
		.from(activityVariant)
		.where(isNull(activityVariant.defaultPoints));
	const activities = await db
		.select({ id: activityType.id })
		.from(activityType);
	const unpricedActivities = await db
		.select({ id: activityType.id })
		.from(activityType)
		.where(isNull(activityType.defaultPoints));

	expect([variants.length, unpricedVariants.length]).toEqual([33, 28]);
	expect([activities.length, unpricedActivities.length]).toEqual([10, 9]);
});

it("carries each price through the read, the variant's and the activity's, and null as null", async () => {
	const catalogue = await readCatalogue(db);
	const activities = catalogue.flatMap((group) => group.activities);
	const offer = (id: string) => activities.find((one) => one.id === id);
	const variantOf = (activityId: string, variantId: string) =>
		offer(activityId)
			?.axes.flatMap((one) => one.variants)
			.find((one) => one.id === variantId);

	expect(offer("client-servicing")).toMatchObject({
		defaultPoints: 10,
		axes: [],
	});
	expect(offer("booth")?.defaultPoints).toBeNull();
	expect(variantOf("booth", "booth-table-top")?.defaultPoints).toBe(20);
	expect(variantOf("post", "post-for-hiring")?.defaultPoints).toBe(5);
	expect(variantOf("post", "post-where-fb-wall")?.defaultPoints).toBeNull();
});
