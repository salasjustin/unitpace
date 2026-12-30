import { and, eq, gte, isNull, ne, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
	agent,
	joinLink,
	type RecruitVia,
	recruit,
	type UserRole,
	user,
} from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import type { Auth } from "./auth.server";
import type { RecruitSignUpInput } from "./recruit-inputs";

export interface RecruitSignUpDeps {
	db: Db;
	/** manila yyyy-mm-dd */
	today: string;
	/** the app's sign-in email to an address a `user` row already holds */
	sendSignIn: (email: string) => Promise<unknown>;
}

export type RecruitSignUpResult =
	| { ok: true }
	/** the link's token names no seat `inviterByLink` finds; nothing was written or sent */
	| { ok: false; reason: "unknown_agent" }
	/** the email already signs someone in; the sign-in email went to it again (`alreadySignedUp`) */
	| { ok: false; reason: "already_signed_up" };

/**
 * the seat whose join token this is, and so the seat whose link may bring a recruit: it holds the
 * token, is not closed, and its agent is in force today — the seats the team table draws, so no
 * recruit lands on an agent the unit counts as gone. null for any other token — one nobody holds
 * reads the same as a gone seat's, so a guesser learns nothing either way
 */
export async function inviterByLink(
	db: Db,
	token: string,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<{ agentCode: string; name: string } | null> {
	const [inviter] = await db
		.select({ agentCode: joinLink.agentCode, name: user.name })
		.from(joinLink)
		.innerJoin(user, eq(user.agentCode, joinLink.agentCode))
		.innerJoin(agent, eq(agent.agentCode, joinLink.agentCode))
		.where(and(eq(joinLink.token, token), seatInForce(today)))
		.limit(1);
	return inviter ?? null;
}

/** over `user` joined to its `agent`: the seat is not closed and its agent serves on `today` */
function seatInForce(today: string) {
	return and(
		ne(user.status, "closed"),
		or(isNull(agent.terminationDate), gte(agent.terminationDate, today)),
	);
}

/** a stranger with an agent's link becomes a recruit: a sign-in with no seat, and its record */
export async function signUpRecruit(
	deps: RecruitSignUpDeps,
	input: RecruitSignUpInput,
): Promise<RecruitSignUpResult> {
	const { db, today, sendSignIn } = deps;
	const [inviter, known] = await Promise.all([
		inviterByLink(db, input.link, today),
		signInWithEmail(db, input.email),
	]);
	if (!inviter) return { ok: false, reason: "unknown_agent" };
	const invitedBy = inviter.agentCode;
	if (known) return alreadySignedUp(deps, known, input, invitedBy);
	const now = new Date();
	const userId = crypto.randomUUID();
	try {
		await db.batch([
			db.insert(user).values({
				id: userId,
				name: input.name,
				email: input.email,
				emailVerified: false,
				role: "recruit",
				status: "active",
				createdAt: now,
				updatedAt: now,
			}),
			db.insert(recruit).values({
				id: crypto.randomUUID(),
				userId,
				invitedBy,
				via: input.via,
				facebook: input.facebook,
				signedUpOn: today,
			}),
		]);
	} catch (error) {
		// the same sign-up sent twice at once: both passed the read above, and email is the one
		// unique a fresh row can collide on
		const raced = isUniqueViolation(error)
			? await signInWithEmail(db, input.email)
			: null;
		if (raced) return alreadySignedUp(deps, raced, input, invitedBy);
		throw error;
	}
	await sendSignIn(input.email);
	return { ok: true };
}

interface KnownSignIn {
	id: string;
	role: UserRole;
	emailVerified: boolean;
}

async function signInWithEmail(
	db: Db,
	email: string,
): Promise<KnownSignIn | null> {
	const [known] = await db
		.select({
			id: user.id,
			role: user.role,
			emailVerified: user.emailVerified,
		})
		.from(user)
		.where(eq(user.email, email))
		.limit(1);
	return known ?? null;
}

/**
 * the address already signs someone in, so the sign-in email goes to it again. a recruit who has
 * never signed in follows the newest link: an unproven first claim is no attribution, or any agent
 * could pre-register a prospect. once they have signed in the link is theirs for good, and a seat's
 * sign-in is never touched
 */
async function alreadySignedUp(
	{ db, sendSignIn }: RecruitSignUpDeps,
	known: KnownSignIn,
	input: RecruitSignUpInput,
	/** the agent code the link resolved to */
	invitedBy: string,
): Promise<RecruitSignUpResult> {
	if (known.role === "recruit" && !known.emailVerified) {
		await db
			.update(recruit)
			.set({ invitedBy, via: input.via })
			.where(eq(recruit.userId, known.id));
	}
	await sendSignIn(input.email);
	return { ok: false, reason: "already_signed_up" };
}

/** a signed-in recruit: their sign-in's identity and their record. no seat, no agent code */
export interface Recruit {
	/** the `user` row's id */
	id: string;
	name: string;
	email: string;
	/** the agent code of the link they signed up from */
	invitedBy: string;
	via: RecruitVia;
	facebook: string | null;
	/** manila yyyy-mm-dd */
	signedUpOn: string;
}

/** the signed-in recruit, or null — for a seat's session too; server-side, from the session cookie */
export async function getCurrentRecruit(
	auth: Auth,
	db: Db,
	headers: Headers,
): Promise<Recruit | null> {
	const result = await auth.api.getSession({ headers });
	if (result?.user.role !== "recruit") return null;
	const { id, name, email } = result.user;
	const [record] = await db
		.select({
			invitedBy: recruit.invitedBy,
			via: recruit.via,
			facebook: recruit.facebook,
			signedUpOn: recruit.signedUpOn,
		})
		.from(recruit)
		.where(eq(recruit.userId, id))
		.limit(1);
	return record ? { id, name, email, ...record } : null;
}
