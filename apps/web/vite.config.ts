import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { claudeSession, tippa } from "tippa";
import { defineConfig, type Plugin } from "vite";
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
							`\n  ➜  No seat to sign in as. ${empty ? "Run pnpm seed-demo." : "Run pnpm dev-sign-in <email>."}\n`,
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
	plugins: [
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
	],
});
