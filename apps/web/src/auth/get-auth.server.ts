import { env, waitUntil } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { type Auth, type AuthDeps, createAuth } from "./auth.server";
import type { AuthEnv } from "./env";

let auth: Auth | undefined;

/** the worker's bindings and runtime secrets; generated types cover config bindings only */
export function authDeps(): AuthDeps {
	const dbBinding: AuthEnv["DB"] = env.DB;
	return {
		env: env as unknown as AuthEnv,
		db: createDb(dbBinding),
		waitUntil,
	};
}

/** one instance per isolate: better auth builds its context on first use */
export function getAuth(): Auth {
	auth ??= createAuth(authDeps());
	return auth;
}
