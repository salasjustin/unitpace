import { and, eq, gt, like } from "drizzle-orm";
import type { Db } from "@/db/client";
import { verification } from "@/db/schema";
import { CLAIM_TOKEN_TTL_SECONDS } from "./paths";

// the verification row keys on the token's hash; its value is the seat id
const prefix = "seat-claim:";

async function identifierFor(token: string) {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(token),
	);
	const hex = Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
	return `${prefix}${hex}`;
}

/** replaces any earlier token for the seat; returns the plain token for the email */
export async function issueClaimToken(db: Db, seatId: string) {
	const now = new Date();
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	const token = btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
	const expiresAt = new Date(now.getTime() + CLAIM_TOKEN_TTL_SECONDS * 1000);
	await db.batch([
		db
			.delete(verification)
			.where(
				and(
					like(verification.identifier, `${prefix}%`),
					eq(verification.value, seatId),
				),
			),
		db.insert(verification).values({
			id: crypto.randomUUID(),
			identifier: await identifierFor(token),
			value: seatId,
			expiresAt,
			createdAt: now,
			updatedAt: now,
		}),
	]);
	return token;
}

/** the seat id a live token points at, without using it up */
export async function peekClaimToken(db: Db, token: string) {
	const [row] = await db
		.select({ seatId: verification.value })
		.from(verification)
		.where(
			and(
				eq(verification.identifier, await identifierFor(token)),
				gt(verification.expiresAt, new Date()),
			),
		)
		.limit(1);
	return row?.seatId ?? null;
}

/** uses the token up; only one concurrent caller gets the seat id */
export async function consumeClaimToken(db: Db, token: string) {
	const [row] = await db
		.delete(verification)
		.where(eq(verification.identifier, await identifierFor(token)))
		.returning({
			seatId: verification.value,
			expiresAt: verification.expiresAt,
		});
	if (!row || row.expiresAt <= new Date()) return null;
	return row.seatId;
}
