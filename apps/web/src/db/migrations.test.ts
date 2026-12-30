import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationsDir = fileURLToPath(
	new URL("../../migrations", import.meta.url),
);

/** a table or column name, bare or quoted as sqlite accepts: `x`, "x", [x] */
const TABLE_NAME = String.raw`(?:\x60(\w+)\x60|"(\w+)"|\[(\w+)\]|(\w+))`;
const DROPPED_TABLE = new RegExp(
	String.raw`\bDROP TABLE\s+${TABLE_NAME}`,
	"gi",
);
const CREATED_TABLE = new RegExp(
	String.raw`\b(?:CREATE TABLE|RENAME TO)\s+${TABLE_NAME}`,
	"gi",
);

const tableNames = (sql: string, pattern: RegExp) =>
	[...sql.matchAll(pattern)].map(
		(match) => match.slice(1).find((name) => name !== undefined) ?? "",
	);

/**
 * sqlite can't alter a constraint, so drizzle-kit answers that kind of change with a
 * create `__new_x` → copy → drop `x` → rename rebuild. on d1 foreign keys can't be switched off,
 * so the rebuild's DROP TABLE cascades every child row away and reports success. a drop the
 * migration never recreates retires the table whole and is no rebuild
 */
function rebuiltTables(sql: string): string[] {
	const created = new Set(tableNames(sql, CREATED_TABLE));
	const dropped = tableNames(sql, DROPPED_TABLE);
	const rebuilt = new Set([
		...[...sql.matchAll(/__new_(\w+)/gi)].map((match) => match[1] ?? ""),
		...dropped.filter((name) => created.has(name)),
	]);
	// a drop whose name didn't parse counts as a rebuild
	const unread = (sql.match(/\bDROP TABLE\b/gi) ?? []).length - dropped.length;
	return [...rebuilt, ...Array<string>(unread).fill("?")];
}

const DROPPED_COLUMN = new RegExp(
	String.raw`\bALTER TABLE\s+${TABLE_NAME}\s+DROP COLUMN\s+${TABLE_NAME}`,
	"gi",
);

/**
 * drizzle-kit answers a declined rename prompt with DROP COLUMN + ADD COLUMN, and the old
 * column's data goes with the drop. returns `table.column` per drop
 */
function droppedColumns(sql: string): string[] {
	const dropped = [...sql.matchAll(DROPPED_COLUMN)].map((match) =>
		match
			.slice(1)
			.filter((name) => name !== undefined)
			.join("."),
	);
	// a drop whose names didn't parse still counts
	const unread = (sql.match(/\bDROP COLUMN\b/gi) ?? []).length - dropped.length;
	return [...dropped, ...Array<string>(unread).fill("?")];
}

/** an entry means the drop was reviewed as intended, not a declined rename */
const REVIEWED_COLUMN_DROPS = new Set<string>();

/**
 * an entry is a rebuild written by hand around the cascade, each with a test that seeds the children
 * before the migration and reads them after it
 */
const REVIEWED_REBUILDS = new Set<string>();

const REBUILD = [
	"PRAGMA foreign_keys=OFF;",
	"CREATE TABLE `__new_client` (`id` text PRIMARY KEY NOT NULL);",
	"INSERT INTO `__new_client`(`id`) SELECT `id` FROM `client`;",
	"DROP TABLE `client`;",
	"ALTER TABLE `__new_client` RENAME TO `client`;",
	"PRAGMA foreign_keys=ON;",
].join("--> statement-breakpoint\n");

describe("generated migrations", () => {
	it("spots a table rebuild", () => {
		expect(rebuiltTables(REBUILD)).toEqual(["client"]);
	});

	it("spots a drop the migration creates again", () => {
		expect(
			rebuiltTables(
				"DROP TABLE `client`;--> statement-breakpoint\nCREATE TABLE `client` (`id` text);",
			),
		).toEqual(["client"]);
	});

	it("lets a whole-table drop through", () => {
		expect(rebuiltTables("DROP TABLE `point_weight`;")).toEqual([]);
	});

	it("spots a rebuild sharing a migration with a whole-table drop", () => {
		expect(
			rebuiltTables(
				`DROP TABLE \`point_weight\`;--> statement-breakpoint\n${REBUILD}`,
			),
		).toEqual(["client"]);
	});

	it.each([['"client"'], ["[client]"], ["client"]])(
		"spots a drop and rename quoted as %s",
		(name) => {
			expect(
				rebuiltTables(`DROP TABLE ${name};\nALTER TABLE x RENAME TO ${name};`),
			).toEqual(["client"]);
		},
	);

	it("spots a drop it can't read a table name from", () => {
		expect(rebuiltTables("DROP TABLE 'point_weight';")).toEqual(["?"]);
	});

	it.each([
		["`user`", "`appointment_date`"],
		['"user"', '"appointment_date"'],
		["user", "appointment_date"],
	])("spots a dropped column quoted as %s.%s", (table, column) => {
		expect(
			droppedColumns(`ALTER TABLE ${table} DROP COLUMN ${column};`),
		).toEqual(["user.appointment_date"]);
	});

	it("spots a dropped column it can't read a name from", () => {
		expect(droppedColumns("ALTER TABLE 'user' DROP COLUMN 'x';")).toEqual([
			"?",
		]);
	});

	it("lets an added column through", () => {
		expect(
			droppedColumns("ALTER TABLE `user` ADD COLUMN `appointment_date` text;"),
		).toEqual([]);
	});

	it("rebuilds no table outside a reviewed migration", () => {
		const files = readdirSync(migrationsDir).filter(
			(name) => name.endsWith(".sql") && !REVIEWED_REBUILDS.has(name),
		);
		expect(files.length).toBeGreaterThan(0);
		for (const name of files) {
			const sql = readFileSync(`${migrationsDir}/${name}`, "utf8");
			expect(rebuiltTables(sql), name).toEqual([]);
		}
	});

	it("drops no column outside a reviewed migration", () => {
		const files = readdirSync(migrationsDir).filter(
			(name) => name.endsWith(".sql") && !REVIEWED_COLUMN_DROPS.has(name),
		);
		for (const name of files) {
			const sql = readFileSync(`${migrationsDir}/${name}`, "utf8");
			expect(droppedColumns(sql), name).toEqual([]);
		}
	});
});
