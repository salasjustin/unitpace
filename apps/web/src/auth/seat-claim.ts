import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";
import type { Db } from "@/db/client";
import type { SeatStatus } from "@/db/schema";
import { consumeClaimToken } from "./claim-token";

/**
 * the invite link signs its holder in to the seat it was sent for: the link reached the
 * seat's email, which proves the address. google is attached afterwards with `linkSocial` on
 * that session, so no provider account is ever joined to a seat by email
 */
export function seatClaim(db: Db) {
	return {
		id: "seat-claim",
		endpoints: {
			acceptSeatClaim: createAuthEndpoint(
				"/seat-claim/accept",
				{ method: "POST", body: z.object({ token: z.string().min(1) }) },
				async (ctx) => {
					const seatId = await consumeClaimToken(db, ctx.body.token);
					const seat = seatId
						? await ctx.context.internalAdapter.findUserById(seatId)
						: null;
					const status = (seat as { status?: SeatStatus } | null)?.status;
					if (!seat || status === "active") {
						throw new APIError("BAD_REQUEST", {
							code: "CLAIM_LINK_INVALID",
							message: "This invite link has expired or was already used.",
						});
					}
					if (status === "closed") {
						throw new APIError("FORBIDDEN", {
							code: "SEAT_CLOSED",
							message: "This seat is closed.",
						});
					}
					const claimed = await ctx.context.internalAdapter.updateUser(
						seat.id,
						{
							status: "active",
							emailVerified: true,
						},
					);
					const session = await ctx.context.internalAdapter.createSession(
						seat.id,
					);
					await setSessionCookie(ctx, { session, user: claimed ?? seat });
					return ctx.json({ seatId: seat.id });
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
