import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	driver: "d1-http",
	schema: "./src/db/schema.ts",
	// cf d1 migrations apply --dir migrations reads from here
	out: "./migrations",
});
