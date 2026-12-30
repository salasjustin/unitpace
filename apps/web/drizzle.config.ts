import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	driver: "d1-http",
	schema: "./src/db/schema.ts",
	// wrangler d1 migrations applies from here (wrangler.jsonc migrations_dir)
	out: "./migrations",
});
