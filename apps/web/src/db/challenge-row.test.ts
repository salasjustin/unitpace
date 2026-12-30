import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	activityVariant,
	challenge,
	challengeRow,
	challengeRowClient,
	challengeRowRule,
	challengeRowVariant,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";

describe("what narrows a challenge row", () => {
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
		await db.delete(challenge);
		await db.insert(challenge).values({
			id: "running-man",
			title: "Running Man",
			startDate: "2026-09-01",
			endDate: "2026-09-30",
		});
		await db.insert(challengeRow).values({
			id: "fb-branding",
			challengeId: "running-man",
			activityTypeId: "post",
			pointsEach: 1,
			sortOrder: 1,
		});
	});

	it("holds two variants of one activity from two axes on one row", async () => {
		await db.insert(challengeRowVariant).values([
			{ rowId: "fb-branding", variantId: "post-where-fb-wall" },
			{ rowId: "fb-branding", variantId: "post-for-branding" },
		]);

		const held = await db
			.select({ axis: activityVariant.axis, name: activityVariant.name })
			.from(challengeRowVariant)
			.innerJoin(
				activityVariant,
				eq(activityVariant.id, challengeRowVariant.variantId),
			)
			.where(eq(challengeRowVariant.rowId, "fb-branding"))
			.orderBy(activityVariant.sortOrder);

		expect(held).toEqual([
			{ axis: "where", name: "FB wall" },
			{ axis: "what for", name: "branding" },
		]);
	});

	it("goes with its row: deleting the row deletes its variants and its rule", async () => {
		await db.insert(challengeRowVariant).values([
			{ rowId: "fb-branding", variantId: "post-where-fb-wall" },
			{ rowId: "fb-branding", variantId: "post-for-branding" },
		]);
		await db
			.insert(challengeRowRule)
			.values({ rowId: "fb-branding", countDays: true });

		await db.delete(challengeRow).where(eq(challengeRow.id, "fb-branding"));

		expect(await db.select().from(challengeRowVariant)).toEqual([]);
		expect(await db.select().from(challengeRowRule)).toEqual([]);
	});

	it.each([
		"challenge_row_variant",
		"challenge_row_rule",
		"challenge_row_client",
	])("declares %s's row_id cascading from challenge_row", async (table) => {
		const keys = await d1.d1
			.prepare(
				"select `from`, `table`, on_delete from pragma_foreign_key_list(?) where `from` = 'row_id'",
			)
			.bind(table)
			.all();

		expect(keys.results).toEqual([
			{ from: "row_id", table: "challenge_row", on_delete: "CASCADE" },
		]);
	});

	describe("by the clients it targets", () => {
		beforeEach(async () => {
			await db.insert(challengeRow).values({
				id: "back-to-doctors",
				challengeId: "running-man",
				funnelStep: "presented",
				pointsEach: 5,
				sortOrder: 2,
			});
		});

		it("holds all four conditions on one row", async () => {
			await db.insert(challengeRowClient).values({
				rowId: "back-to-doctors",
				occupationId: "doctor",
				reachedStep: "presented",
				neverStep: "closed",
				idleDays: 60,
			});

			expect(await db.select().from(challengeRowClient)).toEqual([
				{
					rowId: "back-to-doctors",
					occupationId: "doctor",
					reachedStep: "presented",
					neverStep: "closed",
					idleDays: 60,
				},
			]);
		});

		const NO_CONDITION = {
			occupationId: null,
			reachedStep: null,
			neverStep: null,
			idleDays: null,
		};

		it.each([
			{ occupationId: "doctor" },
			{ reachedStep: "closed" as const },
			{ neverStep: "submitted" as const },
			{ idleDays: 30 },
			{},
		])("holds %o with every other condition null", async (condition) => {
			await db
				.insert(challengeRowClient)
				.values({ rowId: "back-to-doctors", ...condition });

			expect(await db.select().from(challengeRowClient)).toEqual([
				{ rowId: "back-to-doctors", ...NO_CONDITION, ...condition },
			]);
		});

		it("goes with its row: deleting the row deletes its client conditions", async () => {
			await db
				.insert(challengeRowClient)
				.values({ rowId: "back-to-doctors", occupationId: "doctor" });

			await db
				.delete(challengeRow)
				.where(eq(challengeRow.id, "back-to-doctors"));

			expect(await db.select().from(challengeRowClient)).toEqual([]);
		});

		it("targets only an occupation on the unit's list", async () => {
			await expect(
				d1.d1
					.prepare(
						"insert into challenge_row_client (row_id, occupation_id) values (?, ?)",
					)
					.bind("back-to-doctors", "tambay")
					.run(),
			).rejects.toThrow(/FOREIGN KEY/i);
		});

		it("declares occupation_id with no delete rule, as the client's own", async () => {
			const keys = await d1.d1
				.prepare(
					"select `table`, on_delete from pragma_foreign_key_list(?) where `from` = 'occupation_id'",
				)
				.bind("challenge_row_client")
				.all();

			expect(keys.results).toEqual([
				{ table: "occupation", on_delete: "NO ACTION" },
			]);
		});
	});

	it.each([[null], [30]])(
		"keeps a challenge's first days from coded as %s",
		async (days) => {
			await db
				.update(challenge)
				.set({ firstDaysFromCoded: days })
				.where(eq(challenge.id, "running-man"));

			const [read] = await db
				.select({ days: challenge.firstDaysFromCoded })
				.from(challenge)
				.where(eq(challenge.id, "running-man"));

			expect(read?.days).toBe(days);
		},
	);
});
