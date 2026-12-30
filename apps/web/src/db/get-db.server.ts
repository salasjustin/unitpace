import { env } from "cloudflare:workers";
import { createDb } from "./client";

/** the worker's d1 binding as a drizzle client */
export function getDb() {
	return createDb(env.DB);
}
