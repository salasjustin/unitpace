import { eq, inArray, or } from "drizzle-orm";
import { fillSeatInvite } from "emails/fill";
import { ensureAgentRow } from "@/db/agent";
import type { Db } from "@/db/client";
import {
	agent,
	type SeatRole,
	type SeatStatus,
	session,
	user,
} from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import type { Auth, AuthDeps } from "./auth.server";
import { issueClaimToken, peekClaimToken } from "./claim-token";
import { emailBrand, sendEmail } from "./mailer";
import { CLAIM_PATH, CLAIM_TOKEN_TTL_SECONDS } from "./paths";
import { isSeatRole, servesOn } from "./seat-rules";

export interface InviteInput {
	name: string;
	email: string;
	/** null for an admin who doesn't sell */
	agentCode: string | null;
	role: SeatRole;
	/**
	 * yyyy-mm-dd. a date given is written onto the agent row and replaces what it held; none given
	 * leaves an existing row's date alone and leaves a new row's empty
	 */
	appointmentDate?: string;
}

export type InviteResult =
	| { ok: true; seatId: string }
	| { ok: false; reason: "email_taken" | "agent_code_taken" }
	/** the seat exists; resending the invite retries the email */
	| { ok: false; reason: "email_failed"; seatId: string };

export async function createInvite(
	ctx: AuthDeps,
	input: InviteInput,
): Promise<InviteResult> {
	const { db } = ctx;
	const email = input.email.trim().toLowerCase();
	const agentCode = input.agentCode?.trim() || null;
	const clashes = await db
		.select({ email: user.email, agentCode: user.agentCode })
		.from(user)
		.where(
			agentCode
				? or(eq(user.email, email), eq(user.agentCode, agentCode))
				: eq(user.email, email),
		);
	if (clashes.some((c) => c.email === email)) {
		return { ok: false, reason: "email_taken" };
	}
	if (clashes.length > 0) return { ok: false, reason: "agent_code_taken" };

	const now = new Date();
	const seatId = crypto.randomUUID();
	const seatRow = db.insert(user).values({
		id: seatId,
		name: input.name.trim(),
		email,
		emailVerified: false,
		role: input.role,
		status: "invited",
		agentCode,
		createdAt: now,
		updatedAt: now,
	});
	// the agent row lands with the seat: a daily log references the code, so a seat without one can't
	// count. an admin who doesn't sell has neither row nor date. the date passes through as given —
	// an invite with none must not overwrite what the carrier reported for an imported code, and an
	// empty one reads as in force on every day (`inForceOn`) where a guessed date would cut a tenure
	await (agentCode
		? db.batch([ensureAgentRow(db, agentCode, input.appointmentDate), seatRow])
		: seatRow);
	const sent = await sendInvite(ctx, {
		id: seatId,
		name: input.name.trim(),
		email,
	});
	return sent.ok
		? { ok: true, seatId }
		: { ok: false, reason: "email_failed", seatId };
}

export type ResendResult =
	| { ok: true }
	| { ok: false; reason: "not_invited" | "email_failed" };

/** a fresh claim link; the one sent before stops working */
export async function resendInvite(
	ctx: AuthDeps,
	seatId: string,
): Promise<ResendResult> {
	const [seat] = await ctx.db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			status: user.status,
		})
		.from(user)
		.where(eq(user.id, seatId))
		.limit(1);
	if (seat?.status !== "invited") return { ok: false, reason: "not_invited" };
	const sent = await sendInvite(ctx, seat);
	return sent.ok ? { ok: true } : { ok: false, reason: "email_failed" };
}

export interface ClaimPreview {
	seatId: string;
	name: string;
	email: string;
	agentCode: string | null;
}

/** the seat a claim link is for, for *Claim your seat*; null when the link is dead */
export async function readClaimToken(
	{ db }: AuthDeps,
	token: string,
): Promise<ClaimPreview | null> {
	const seatId = await peekClaimToken(db, token);
	if (!seatId) return null;
	const [seat] = await db
		.select({
			seatId: user.id,
			name: user.name,
			email: user.email,
			agentCode: user.agentCode,
			status: user.status,
		})
		.from(user)
		.where(eq(user.id, seatId))
		.limit(1);
	if (seat?.status !== "invited") return null;
	const { status: _, ...preview } = seat;
	return preview;
}

export interface Seat {
	id: string;
	name: string;
	email: string;
	role: SeatRole;
	status: SeatStatus;
	/** the agent row holding this seat's name, service dates and tree edge; null on an admin */
	agentCode: string | null;
	/** the avatar: `/api/photos/…` when uploaded here, else null: a google sign-in never sets it */
	image: string | null;
}

/**
 * the signed-in seat, or null; server-side, from the request's session cookie. null for a recruit —
 * for any role but the seat roles — so no seat guard or middleware sees one. null too once the
 * seat's agent has left: a prism pull dates the departure before the um closes the seat, and
 * until then the session outlives the service
 */
export async function getCurrentSeat(
	auth: Auth,
	db: Db,
	headers: Headers,
): Promise<Seat | null> {
	const u = (await auth.api.getSession({ headers }))?.user;
	if (!u || !isSeatRole(u.role)) return null;
	if (u.agentCode && !(await agentServesToday(db, u.agentCode))) return null;
	return {
		id: u.id,
		name: u.name,
		email: u.email,
		role: u.role,
		status: u.status as SeatStatus,
		agentCode: u.agentCode ?? null,
		image: u.image ?? null,
	};
}

async function agentServesToday(db: Db, agentCode: string) {
	const [row] = await db
		.select({ terminationDate: agent.terminationDate })
		.from(agent)
		.where(eq(agent.agentCode, agentCode))
		.limit(1);
	return servesOn(row?.terminationDate ?? null, manilaDate());
}

export type CloseResult = { ok: true } | { ok: false; reason: "not_found" };

/** marks the seat departed and signs it out everywhere */
export async function closeSeat(
	{ db }: AuthDeps,
	seatId: string,
	/** yyyy-mm-dd; defaults to today in manila */
	terminationDate = manilaDate(new Date()),
): Promise<CloseResult> {
	const [closed] = await db.batch([
		db
			.update(user)
			.set({ status: "closed", updatedAt: new Date() })
			.where(eq(user.id, seatId))
			.returning({ id: user.id }),
		// the date belongs to the code, not the seat. the subquery keeps this one batch — a branch
		// would need the code read first — and a seat with no code matches no agent row
		db
			.update(agent)
			.set({ terminationDate })
			.where(
				inArray(
					agent.agentCode,
					db
						.select({ agentCode: user.agentCode })
						.from(user)
						.where(eq(user.id, seatId)),
				),
			),
		db.delete(session).where(eq(session.userId, seatId)),
	]);
	return closed.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

async function sendInvite(
	{ env, db, mailer }: AuthDeps,
	seat: { id: string; name: string; email: string },
) {
	const token = await issueClaimToken(db, seat.id);
	return sendEmail({ env, mailer }, "seat invite", {
		to: seat.email,
		...fillSeatInvite({
			...emailBrand(env),
			name: seat.name,
			link: `${env.BETTER_AUTH_URL}${CLAIM_PATH}?token=${token}`,
			expiresInDays: CLAIM_TOKEN_TTL_SECONDS / 86_400,
		}),
	});
}
