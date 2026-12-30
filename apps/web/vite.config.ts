import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";
import { localSeats, mintClaimLink } from "./scripts/dev-sign-in.mjs";

/**
 * prints a working sign-in link under the dev server's own banner, so local sign-in never waits on
 * an email. it reads the local database only, and a failure is a note rather than a dead dev server
 */
function devSignIn(): Plugin {
	return {
		name: "dev-sign-in",
		apply: "serve",
		configureServer(server) {
			const printUrls = server.printUrls.bind(server);
			server.printUrls = () => {
				printUrls();
				// after the banner and off the critical path: minting shells out to wrangler
				void Promise.resolve().then(() => {
					const origin = server.resolvedUrls?.local[0];
					if (!origin) return;
					try {
						const seat = mintClaimLink({ origin, unlessLive: true });
						if (seat?.link === null) {
							server.config.logger.info(
								`\n  ➜  ${seat.name} (${seat.role}) has a live session. Run pnpm dev-sign-in for a fresh link.\n`,
							);
							return;
						}
						if (seat) {
							server.config.logger.info(
								`\n  ➜  Sign in as ${seat.name} (${seat.role}):\n  ➜  ${seat.link}\n`,
							);
							return;
						}
						const empty = localSeats().length === 0;
						server.config.logger.info(
							`\n  ➜  No seat to sign in as. ${empty ? "Run pnpm --filter web seed-demo." : "Run pnpm dev-sign-in <email>."}\n`,
						);
					} catch (error) {
						server.config.logger.info(
							`\n  ➜  No sign-in link: ${error instanceof Error ? error.message : String(error)}\n`,
						);
					}
				});
			};
		},
	};
}

export default defineConfig({
	// pinned, and strict: the oauth providers hold a redirect uri per port, so a dev server that
	// drifted to the next free one would answer google with a mismatch nothing on screen explains.
	// a busy port is a refusal to start rather than a quiet move
	server: { port: 5128, strictPort: true },
	resolve: { tsconfigPaths: true },
	plugins: lazyPlugins(async () => {
		const [
			{ cloudflare },
			{ default: tailwindcss },
			{ tanstackStart },
			{ default: viteReact },
			{ claudeSession, tippa },
		] = await Promise.all([
			import("@cloudflare/vite-plugin"),
			import("@tailwindcss/vite"),
			import("@tanstack/react-start/plugin/vite"),
			import("@vitejs/plugin-react"),
			import("tippa"),
		]);
		return [
			cloudflare({ viteEnvironment: { name: "ssr" } }),
			// pages never render on the server: workers free plan caps cpu at 10 ms per call
			tanstackStart({
				spa: {
					enabled: true,
					// assets' single-page-application fallback serves /index.html, not start's default /_shell.html
					prerender: { outputPath: "/index" },
				},
				// pinned, not defaulted: wrangler.jsonc run_worker_first lists the same path, and one missing
				// there answers every server-function call 200 with index.html
				serverFns: { base: "/_serverFn" },
			}),
			viteReact(),
			tailwindcss(),
			devSignIn(),
			// dev-only element picker that sends notes to the Claude session opened at the repo root
			tippa({ agent: claudeSession() }),
		];
	}),
	run: {
		tasks: {
			// gitignored build output: an explicit input list keeps the app's own
			// source out of the hash
			"sync-brand": {
				command: "brand-sync public",
				cache: {
					input: [
						{ pattern: "packages/brand/icons/**", base: "workspace" },
						{ pattern: "packages/brand/sync.mjs", base: "workspace" },
					],
					output: [
						"public/favicon.*",
						"public/apple-touch-icon.png",
						"public/icon-*.png",
						"public/mark.svg",
					],
				},
			},
			build: {
				command: "vp build",
				dependsOn: [{ task: "build", from: "dependencies" }, "sync-brand"],
				cache: {
					env: ["VITE_UNIT_NAME"],
					output: ["dist/**"],
				},
			},
			dev: {
				command: "vp dev",
				dependsOn: ["sync-brand"],
				cache: false,
			},
			deploy: {
				command: "wrangler deploy",
				dependsOn: ["build"],
				cache: false,
			},
			test: {
				command: "vp test",
				dependsOn: [{ task: "build", from: "dependencies" }],
				cache: {
					input: [{ auto: true }, ".dev.vars", ".dev.vars.example"],
				},
			},
			typecheck: {
				// checks against the committed .dev.vars.example so a stale
				// worker-configuration.d.ts fails the gate on any clone
				command:
					"wrangler types --check --env-file .dev.vars.example && tsc --noEmit",
				dependsOn: [{ task: "build", from: "dependencies" }],
				cache: {
					input: [
						{ auto: true },
						".dev.vars.example",
						{ pattern: "tsconfig.base.json", base: "workspace" },
					],
					output: [],
				},
			},
			"cf-typegen": {
				// regenerates worker-configuration.d.ts from wrangler.jsonc; a stale
				// cache hit would ship an outdated binding surface
				command: "wrangler types --env-file .dev.vars.example",
				cache: false,
			},
			"first-um": {
				// hits a live deployment and sends an email — never cache, never build first.
				// cache: false also passes SETUP_TOKEN from the shell untouched
				command: "node scripts/first-um.mjs",
				cache: false,
			},
			"dev-sign-in": {
				// writes a one-off token into the local database; a cache hit would reprint a spent one.
				// cache: false also passes DEV_ORIGIN from the shell untouched
				command: "node scripts/dev-sign-in.mjs",
				cache: false,
			},
			"db:generate": {
				command: "drizzle-kit generate",
				cache: false,
			},
			"db:migrate:local": {
				command: "wrangler d1 migrations apply DB --local",
				cache: false,
			},
			"db:migrate:remote": {
				command: "wrangler d1 migrations apply DB --remote",
				cache: false,
			},
		},
	},
});
