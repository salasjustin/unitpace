import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import cloudflareConfig from "../cloudflare.config";

// read vite.config.ts as text: importing it would load the cloudflare plugin
const readViteConfig = () =>
	readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

describe("server-function base", () => {
	it("is set in vite.config.ts and routed to the worker by cloudflare.config.ts", () => {
		const base = readViteConfig().match(
			/serverFns:\s*\{[^}]*\bbase:\s*["']([^"']+)["']/,
		)?.[1];
		expect(base).toBeDefined();

		const worker = cloudflareConfig.worker;
		const runWorkerFirst =
			worker && typeof worker === "object" && "assets" in worker
				? worker.assets?.runWorkerFirst
				: undefined;
		// unlisted paths fall to the spa fallback: 200 with index.html, and the write never runs
		expect(runWorkerFirst).toContain(`${base}/*`);
	});
});
