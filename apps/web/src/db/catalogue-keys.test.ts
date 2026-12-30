import { afterAll, beforeAll, expect, it } from "vitest";
import { startD1 } from "@/testing/d1";

/**
 * the catalogue's keys as the database holds them, asserted against a real d1 with every migration
 * applied and nothing else — the seed's own rows are the ones a duplicate collides with. these are
 * the halves no write path can bypass, so they are tested here rather than through the composer
 */
let d1: Awaited<ReturnType<typeof startD1>>;

beforeAll(async () => {
	d1 = await startD1();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const insertCategory = (id: string, name: string) =>
	d1.d1
		.prepare("insert into category (id, name, sort_order) values (?, ?, ?)")
		.bind(id, name, 90)
		.run();

const insertActivity = (id: string, categoryId: string, name: string) =>
	d1.d1
		.prepare(
			"insert into activity_type (id, category_id, name, recorded_by, sort_order) values (?, ?, ?, 'agent', ?)",
		)
		.bind(id, categoryId, name, 90)
		.run();

it("refuses a category whose name differs from one already there only in case", async () => {
	// 'Advertisement' is the furnished seed's; nobody means a second category by the same word
	await expect(insertCategory("lower-ad", "advertisement")).rejects.toThrow(
		/UNIQUE/i,
	);
	await expect(insertCategory("shouty-ad", "ADVERTISEMENT")).rejects.toThrow(
		/UNIQUE/i,
	);
});

it("keeps the capitals the um typed rather than folding the stored name", async () => {
	await insertCategory("branding", "Brand Building");
	const row = await d1.d1
		.prepare("select name from category where id = ?")
		.bind("branding")
		.first<{ name: string }>();

	expect(row?.name).toBe("Brand Building");
	await expect(insertCategory("branding-2", "brand building")).rejects.toThrow(
		/UNIQUE/i,
	);
});

it("refuses two activities in one category differing only in case", async () => {
	await expect(
		insertActivity("lower-post", "advertisement", "post"),
	).rejects.toThrow(/UNIQUE/i);
});

it("leaves the same activity name free in another category", async () => {
	await insertActivity("productivity-post", "productivity", "Post");
	const row = await d1.d1
		.prepare("select category_id from activity_type where id = ?")
		.bind("productivity-post")
		.first<{ category_id: string }>();

	expect(row?.category_id).toBe("productivity");
});

it("reads an activity's logged-event count off an index rather than the whole table", async () => {
	const plan = await d1.d1
		.prepare(
			"explain query plan select count(*) from activity where activity_type_id = ?",
		)
		.bind("post")
		.all<{ detail: string }>();

	expect(plan.results.map((step) => step.detail).join(" ")).toContain(
		"activity_activityTypeId_idx",
	);
});

const insertOccupation = (id: string, name: string) =>
	d1.d1
		.prepare("insert into occupation (id, name, sort_order) values (?, ?, ?)")
		.bind(id, name, 90)
		.run();

it("refuses an occupation the furnished list already holds in other capitals", async () => {
	// the list the sweep's *Add* writes to, and the one every picker renders: two rows for one job
	// is the near-duplicate the sweep exists to prevent (t12)
	await expect(insertOccupation("shouty-driver", "Driver")).rejects.toThrow(
		/UNIQUE/i,
	);
	await expect(insertOccupation("lower-ofw", "ofw")).rejects.toThrow(/UNIQUE/i);
});
