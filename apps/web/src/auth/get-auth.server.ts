import { env, waitUntil } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { type Auth, type AuthDeps, createAuth } from "./auth.server";
import type { AuthEnv } from "./env";

let auth: Auth | undefined;

/** the worker's bindings and vars; worker-configuration.d.ts types the binding only */
export function authDeps(): AuthDeps {
	return { env: env as AuthEnv, db: createDb(env.DB), waitUntil };
}

/** one instance per isolate: better auth builds its context on first use */
export function getAuth(): Auth {
	auth ??= createAuth(authDeps());
	return auth;
}
