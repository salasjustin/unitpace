import { getTableConfig } from "drizzle-orm/sqlite-core";
import { afterAll, beforeAll, expect, it } from "vitest";
import { dismissedOccupation } from "@/db/schema";
import { startD1 } from "@/testing/d1";

/**
 * where *Leave* lives: the um has seen a typed occupation and it is not an occupation, so the sweep
 * must not offer it again (ticket t12). asserted against a real d1 with every migration applied,
 * as the catalogue's keys are — the uniqueness and the shape are the halves no write path can
 * bypass
 */
let d1: Awaited<ReturnType<typeof startD1>>;

beforeAll(async () => {
	d1 = await startD1();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const dismiss = (id: string, value: string) =>
	d1.d1
		.prepare("insert into dismissed_occupation (id, value) values (?, ?)")
		.bind(id, value)
		.run();

it("records a dismissal and reads it back with the day it was made", async () => {
	await dismiss("dismissal-tambay", "tambay lang");
	const row = await d1.d1
		.prepare(
			"select value, dismissed_at from dismissed_occupation where id = ?",
		)
		.bind("dismissal-tambay")
		.first<{ value: string; dismissed_at: number }>();

	expect(row?.value).toBe("tambay lang");
	expect(row?.dismissed_at).toBeGreaterThan(Date.parse("2026-01-01"));
});

it("refuses the same value twice, however the next agent capitalised it", async () => {
	await expect(dismiss("dismissal-again", "tambay lang")).rejects.toThrow(
		/UNIQUE/i,
	);
	await expect(dismiss("dismissal-shouty", "Tambay Lang")).rejects.toThrow(
		/UNIQUE/i,
	);
});

it("holds the value and the day alone, so no read behind the sweep can reach a client", () => {
	// the acceptance line no filter can be trusted with: a dismissal is a fact about a typed string
	// in the unit, and a column pointing at the client who typed it would put an alias one join away
	const config = getTableConfig(dismissedOccupation);

	expect(config.columns.map((column) => column.name).sort()).toEqual([
		"dismissed_at",
		"id",
		"value",
	]);
	expect(config.foreignKeys.map((key) => key.reference().foreignTable)).toEqual(
		[],
	);
});
