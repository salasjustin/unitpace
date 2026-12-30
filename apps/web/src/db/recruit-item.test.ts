import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, recruit, recruitItem, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";

/**
 * a recruit's progress through the journey (ticket t27): one row per item done, keyed on the
 * recruit and the item. asserted against a real d1 with every migration applied, so the items
 * named below are the journey's seeded ones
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

beforeEach(async () => {
	await db.batch([
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values({ agentCode: "70100002" });
	// raw, because the role a recruit signs in under is the auth leg's to type
	await d1.d1
		.prepare(
			"insert into user (id, name, email, role, status) values ('user-ella', 'Ella Villanueva', 'ella@example.test', 'recruit', 'active'), ('user-jun', 'Jun Reyes', 'jun@example.test', 'recruit', 'active')",
		)
		.run();
	await db.insert(recruit).values([
		{
			id: "recruit-ella",
			userId: "user-ella",
			invitedBy: "70100002",
			via: "link",
			signedUpOn: "2026-09-01",
		},
		{
			id: "recruit-jun",
			userId: "user-jun",
			invitedBy: "70100002",
			via: "qr",
			signedUpOn: "2026-09-02",
		},
	]);
});

/** the sqlite message behind a refused write; drizzle wraps it as the cause of its own */
const refusal = (write: Promise<unknown>) =>
	write.then(
		() => "written",
		(error: Error) => String(error.cause),
	);

const itemsOf = (recruitId: string) =>
	db
		.select()
		.from(recruitItem)
		.where(eq(recruitItem.recruitId, recruitId))
		.orderBy(asc(recruitItem.itemId));

it("holds a tick, a dated tick and a payment against the recruit, and the career preview's route", async () => {
	await db.insert(recruitItem).values([
		{
			recruitId: "recruit-ella",
			itemId: "career-preview-attended",
			doneOn: "2026-08-30",
			via: "table-top",
		},
		{
			recruitId: "recruit-ella",
			itemId: "application-tin",
			doneOn: "2026-09-03",
		},
		{ recruitId: "recruit-ella", itemId: "exam-sitting", doneOn: "2026-10-11" },
		{
			recruitId: "recruit-ella",
			itemId: "exam-fee",
			doneOn: "2026-09-05",
			receiptNumber: "OR 0048213",
		},
	]);

	expect(await itemsOf("recruit-ella")).toEqual([
		{
			recruitId: "recruit-ella",
			itemId: "application-tin",
			doneOn: "2026-09-03",
			receiptNumber: null,
			via: null,
		},
		{
			recruitId: "recruit-ella",
			itemId: "career-preview-attended",
			doneOn: "2026-08-30",
			receiptNumber: null,
			via: "table-top",
		},
		{
			recruitId: "recruit-ella",
			itemId: "exam-fee",
			doneOn: "2026-09-05",
			receiptNumber: "OR 0048213",
			via: null,
		},
		{
			recruitId: "recruit-ella",
			itemId: "exam-sitting",
			doneOn: "2026-10-11",
			receiptNumber: null,
			via: null,
		},
	]);
});

it("refuses a second row for the same recruit and item, while another recruit may hold it", async () => {
	const tick = (recruitId: string, doneOn: string) =>
		db
			.insert(recruitItem)
			.values({ recruitId, itemId: "application-tin", doneOn });
	await tick("recruit-ella", "2026-09-03");

	expect(await refusal(tick("recruit-ella", "2026-09-04"))).toMatch(
		/UNIQUE constraint failed: recruit_item\.recruit_id, recruit_item\.item_id/,
	);
	expect(await refusal(tick("recruit-jun", "2026-09-04"))).toBe("written");
});

it("refuses an item the journey does not hold", async () => {
	expect(
		await refusal(
			db.insert(recruitItem).values({
				recruitId: "recruit-ella",
				itemId: "exam-no-such-item",
				doneOn: "2026-09-03",
			}),
		),
	).toMatch(/FOREIGN KEY constraint failed/);
});

it("goes with the recruit it belongs to", async () => {
	await db.insert(recruitItem).values([
		{
			recruitId: "recruit-ella",
			itemId: "application-tin",
			doneOn: "2026-09-03",
		},
		{
			recruitId: "recruit-jun",
			itemId: "application-tin",
			doneOn: "2026-09-04",
		},
	]);

	await db.delete(recruit).where(eq(recruit.id, "recruit-ella"));

	expect(await itemsOf("recruit-ella")).toEqual([]);
	expect(await itemsOf("recruit-jun")).toHaveLength(1);
});

it("holds the cascade on the recruit and no delete rule on the item, as migrated", async () => {
	const { results } = await d1.d1
		.prepare(
			'select "from", "table", "to", on_delete from pragma_foreign_key_list(\'recruit_item\') order by "from"',
		)
		.all();

	expect(results).toEqual([
		{
			from: "item_id",
			table: "journey_item",
			to: "id",
			on_delete: "NO ACTION",
		},
		{ from: "recruit_id", table: "recruit", to: "id", on_delete: "CASCADE" },
	]);
});
