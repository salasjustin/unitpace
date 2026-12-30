import process from "node:process";
import { bindings, defineConfig } from "cf/config";

const D1_ID_RE =
	/^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[0-9a-f]{32})$/i;
const HOSTNAME_RE =
	/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

const rawD1Id = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
if (rawD1Id && !D1_ID_RE.test(rawD1Id)) {
	throw new Error(
		`Invalid CLOUDFLARE_D1_DATABASE_ID: expected a Cloudflare D1 UUID, got ${JSON.stringify(rawD1Id)}.`,
	);
}

const rawDomain = process.env.CLOUDFLARE_DOMAIN?.trim();
if (rawDomain && !HOSTNAME_RE.test(rawDomain)) {
	throw new Error(
		`Invalid CLOUDFLARE_DOMAIN: expected a bare hostname like pru.example.com, got ${JSON.stringify(rawDomain)}.`,
	);
}

// replace the default UUID below with the `uuid` returned by
// `cf d1 create --name unitpace --primary-location-hint apac`,
// or set CLOUDFLARE_D1_DATABASE_ID in your deploy environment
export const D1_DATABASE_ID = rawD1Id || "00000000-0000-4000-8000-000000000000";

export default defineConfig({
	worker: {
		name: "unitpace",
		entrypoint: "@tanstack/react-start/server-entry",
		compatibilityDate: "2026-09-16",
		compatibilityFlags: ["nodejs_compat"],
		workersDev: false,
		// one custom domain only (bare hostname; BETTER_AUTH_URL must be the matching https:// origin with no trailing slash).
		// uncomment `domains` below or set CLOUDFLARE_DOMAIN in your deploy environment:
		// domains: ["pru.example.com"],
		...(rawDomain ? { domains: [rawDomain] } : {}),
		assets: {
			// the vite plugin sets the directory to the client build.
			// start ssr-renders any request that reaches the worker, so navigations must stay on assets:
			// unmatched paths get index.html (the spa shell) and only server functions, auth, setup and photos run the worker
			notFoundHandling: "single-page-application",
			// /_serverFn is serverFns.base in vite.config.ts
			runWorkerFirst: [
				"/_serverFn/*",
				"/api/auth/*",
				"/api/setup/*",
				"/api/photos/*",
			],
		},
		env: {
			DB: bindings.d1({
				name: "unitpace",
				id: D1_DATABASE_ID,
			}),
			PHOTOS: bindings.r2({
				name: "unitpace-photos",
			}),
		},
		observability: {
			enabled: true,
			redactQueryString: true,
			logs: { enabled: true, invocationLogs: false },
			traces: { enabled: true },
		},
	},
});
