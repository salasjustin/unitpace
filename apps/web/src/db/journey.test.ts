import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { journeyItem, journeyItemRoute } from "@/db/schema";
import { startD1 } from "@/testing/d1";

/**
 * the recruit journey a fresh deployment starts with (ticket t26, *The approved board decides the
 * journey's shape*). the harness applies every migration and nothing else, so every row below came
 * out of the migrations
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

/**
 * the board's 25 requirements in its order, under the funnel's eight groups — verbatim but for the
 * two attendance items, renamed to nouns (plan/career-preview)
 */
const SEEDED = {
	"career-preview": ["Career preview"],
	application: [
		"E-Licensing detail form",
		"Proof of valid ID",
		"Proof of TIN",
		"Proof of SSS",
	],
	exam: [
		"Registration form",
		"Valid government ID",
		"Authority to Deduct form",
		"Photo and e-signature on Form 0930",
		"1x1 or passport photo",
		"PRU Review certificate",
		"IIAP registration file",
		"Official receipt",
		"Exam fee",
		"Registered for the exam",
		"Exam sitting",
		"Results",
	],
	"mtm-debriefing": ["Paid", "Debriefing"],
	btc: ["Paid"],
	licensing: ["Paid"],
	"rop-1": ["ILT 1", "ILT 2"],
	coding: ["Date coded", "Agent code"],
};

type JourneyItem = typeof journeyItem.$inferSelect;

const seededItems = () =>
	db.select().from(journeyItem).orderBy(asc(journeyItem.sortOrder));

/** one field of each group's items, in sort order, keyed by group */
const perGroup = <T>(items: JourneyItem[], pick: (item: JourneyItem) => T) =>
	Object.fromEntries(
		Object.keys(SEEDED).map((group) => [
			group,
			items.filter((item) => item.funnelGroup === group).map(pick),
		]),
	);

it("holds the board's 25 requirements, each group's in the board's order", async () => {
	const items = await seededItems();

	expect(items).toHaveLength(25);
	expect(perGroup(items, (item) => item.name)).toEqual(SEEDED);
});

it("gives each item the kind the board marks it with, and the coding pair their own", async () => {
	expect(perGroup(await seededItems(), (item) => item.kind)).toEqual({
		"career-preview": ["dated"],
		application: ["tick", "tick", "tick", "tick"],
		exam: [
			...Array<string>(8).fill("tick"),
			"payment",
			"tick",
			"dated",
			"tick",
		],
		"mtm-debriefing": ["payment", "dated"],
		btc: ["payment"],
		licensing: ["payment"],
		"rop-1": ["dated", "dated"],
		coding: ["coded-on", "agent-code"],
	});
});

it("marks the route-specific exam requirements with their routes, and leaves every other item on all four", async () => {
	const items = await seededItems();
	const routes = await db
		.select()
		.from(journeyItemRoute)
		.orderBy(asc(journeyItemRoute.route));
	const routesOf = Object.fromEntries(
		items.map((item) => [
			`${item.funnelGroup}: ${item.name}`,
			routes
				.filter((route) => route.itemId === item.id)
				.map((route) => route.route),
		]),
	);

	expect(
		Object.fromEntries(
			Object.entries(routesOf).filter(([, applies]) => applies.length > 0),
		),
	).toEqual({
		"exam: Photo and e-signature on Form 0930": [
			"iiap-offsite-trad",
			"iiap-online-trad",
		],
		"exam: PRU Review certificate": ["iiap-offsite-trad", "iiap-online-trad"],
		"exam: IIAP registration file": ["iiap-offsite-trad", "iiap-online-trad"],
	});
	expect(routes).toHaveLength(6);
});

it("carries the board's notes verbatim, and no fee figure in any name or note", async () => {
	const items = await seededItems();

	expect(
		Object.fromEntries(
			items
				.filter((item) => item.note !== null)
				.map((item) => [`${item.funnelGroup}: ${item.name}`, item.note]),
		),
	).toEqual({
		"exam: Registration form":
			"Form 0930 on IIAP routes, Excel file on IC routes",
		"exam: Photo and e-signature on Form 0930": "IIAP routes",
		"exam: 1x1 or passport photo":
			"white background on IIAP routes, red on IC routes",
		"exam: PRU Review certificate": "IIAP routes",
		"exam: IIAP registration file": "IIAP routes",
		"coding: Date coded": "from the Agent List import",
		"coding: Agent code": "typed by the admin",
	});
	// the guide's figures read ₱1,300 and the sheet's P1,500
	const FEE_FIGURE = /₱|\bP\s?\d|\d,\d{3}|peso|php/i;
	expect(
		items
			.flatMap((item) => [item.name, item.note ?? ""])
			.filter((text) => FEE_FIGURE.test(text)),
	).toEqual([]);
});

it("takes an item's routes with it when the item is deleted, as migrated", async () => {
	await db.insert(journeyItem).values({
		id: "exam-mock-exam",
		funnelGroup: "exam",
		name: "Mock exam",
		kind: "tick",
		sortOrder: 13,
	});
	await db.insert(journeyItemRoute).values([
		{ itemId: "exam-mock-exam", route: "ic-online" },
		{ itemId: "exam-mock-exam", route: "ic-offsite" },
	]);

	await db.delete(journeyItem).where(eq(journeyItem.id, "exam-mock-exam"));

	expect(
		await db
			.select()
			.from(journeyItemRoute)
			.where(eq(journeyItemRoute.itemId, "exam-mock-exam")),
	).toEqual([]);
	const { results } = await d1.d1
		.prepare(
			'select "from", "table", "to", on_delete from pragma_foreign_key_list(\'journey_item_route\')',
		)
		.all();
	expect(results).toEqual([
		{ from: "item_id", table: "journey_item", to: "id", on_delete: "CASCADE" },
	]);
});
