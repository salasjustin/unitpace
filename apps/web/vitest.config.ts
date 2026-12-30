import { defineConfig } from "vitest/config";

// kept apart from vite.config.ts: the cloudflare plugin there would start workerd for unit tests
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		// the default is one worker per core, and every d1 test file boots its own workerd; on an 8 gb
		// machine that times files out, where three stay green
		maxWorkers: 3,
	},
});
