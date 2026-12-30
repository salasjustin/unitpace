import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { joinLink } from "@/db/schema";

/** 128 random bits as base64url without padding: 22 characters that sit in a path unescaped */
export function newJoinToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}

async function readJoinToken(db: Db, agentCode: string) {
	const [row] = await db
		.select({ token: joinLink.token })
		.from(joinLink)
		.where(eq(joinLink.agentCode, agentCode));
	return row?.token;
}

/**
 * the agent's join token, made the first time it is asked for. two first calls at once each insert,
 * the second is ignored, and both return the stored token
 */
export async function ensureJoinLink(
	db: Db,
	agentCode: string,
	today: string,
): Promise<string> {
	const stored = await readJoinToken(db, agentCode);
	if (stored) return stored;
	// the target is the agent alone, so a token colliding with another agent's throws rather than
	// being ignored and leaving this agent with none
	await db
		.insert(joinLink)
		.values({ agentCode, token: newJoinToken(), createdOn: today })
		.onConflictDoNothing({ target: joinLink.agentCode });
	const token = await readJoinToken(db, agentCode);
	if (!token) throw new Error(`no join link stored for ${agentCode}`);
	return token;
}
