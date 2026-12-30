import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

const root = join(import.meta.dirname, "../..");
const migrationsDir = join(root, "migrations");

async function applyMigrations(d1: D1Database, files: string[]) {
	for (const file of files) {
		const sql = await readFile(join(migrationsDir, file), "utf8");
		const statements = sql
			.split("--> statement-breakpoint")
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.batch(statements.map((s) => d1.prepare(s)));
	}
}

/**
 * the wrangler.jsonc DB binding as a real local d1 (workerd), in memory, with the repo's
 * migrations applied. vitest-pool-workers peers on vitest 4, so tests reach d1 from node
 */
export async function startD1() {
	const proxy = await getPlatformProxy<{ DB: D1Database }>({
		configPath: join(root, "wrangler.jsonc"),
		persist: false,
		remoteBindings: false,
		envFiles: [],
	});
	const d1 = proxy.env.DB;
	const files = (await readdir(migrationsDir))
		.filter((f) => f.endsWith(".sql"))
		.sort();
	await applyMigrations(d1, files);
	return { d1, dispose: proxy.dispose };
}
