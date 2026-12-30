import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// read as text: importing vite.config.ts would load the cloudflare plugin
const readConfig = (name: string) =>
	readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

describe("server-function base", () => {
	it("is set in vite.config.ts and routed to the worker by wrangler.jsonc", () => {
		const base = readConfig("vite.config.ts").match(
			/serverFns:\s*{\s*base:\s*"([^"]+)"/,
		)?.[1];
		expect(base).toBeDefined();

		const runWorkerFirst = readConfig("wrangler.jsonc").match(
			/"run_worker_first":\s*\[([^\]]*)\]/,
		)?.[1];
		// unlisted paths fall to the spa fallback: 200 with index.html, and the write never runs
		expect(runWorkerFirst).toContain(`"${base}/*"`);
	});
});
