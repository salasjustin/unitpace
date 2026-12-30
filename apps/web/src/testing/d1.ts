import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Miniflare } from "miniflare";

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
 * an in-memory local d1 (workerd via Miniflare) for the DB binding, with the repo's
 * migrations applied. tests reach d1 from node so plain unit tests do not boot workerd
 */
export async function startD1() {
	const mf = new Miniflare({
		enableDevRegistry: false,
		workers: [
			{
				config: {
					name: "unitpace-d1-test",
					compatibilityDate: "2026-09-16",
					compatibilityFlags: ["nodejs_compat"],
					manifest: {
						mainModule: "worker.mjs",
						modules: {
							"worker.mjs": {
								type: "esm",
								contents:
									"export default { fetch() { return new Response(null, { status: 404 }); } };",
							},
						},
					},
					env: {
						DB: { type: "d1", name: "unitpace", id: "unitpace-test" },
					},
				},
			},
		],
	});
	try {
		const d1 = (await mf.getD1Database("DB")) as unknown as D1Database;
		const files = (await readdir(migrationsDir))
			.filter((f) => f.endsWith(".sql"))
			.sort();
		await applyMigrations(d1, files);
		return { d1, dispose: () => mf.dispose() };
	} catch (error) {
		await mf.dispose();
		throw error;
	}
}
