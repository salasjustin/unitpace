import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type SeatRole, user } from "@/db/schema";
import type { AuthDeps } from "./auth.server";
import { isSeatRole, mayManage } from "./seat-rules";
import {
	type CloseResult,
	closeSeat,
	createInvite,
	type InviteInput,
	type InviteResult,
	type ResendResult,
	resendInvite,
} from "./seats.server";

type Actor = { role: SeatRole };
type Forbidden = { ok: false; reason: "forbidden" };
const forbidden: Forbidden = { ok: false, reason: "forbidden" };

export async function inviteAs(
	ctx: AuthDeps,
	actor: Actor,
	input: InviteInput,
): Promise<InviteResult | Forbidden> {
	if (!mayManage(actor.role, input.role)) return forbidden;
	return createInvite(ctx, input);
}

export async function resendAs(
	ctx: AuthDeps,
	actor: Actor,
	seatId: string,
): Promise<ResendResult | Forbidden> {
	const role = await roleOf(ctx.db, seatId);
	if (!role) return { ok: false, reason: "not_invited" };
	if (!mayManage(actor.role, role)) return forbidden;
	return resendInvite(ctx, seatId);
}

export async function closeAs(
	ctx: AuthDeps,
	actor: Actor,
	seatId: string,
	/** yyyy-mm-dd; defaults to today in manila */
	terminationDate?: string,
): Promise<CloseResult | Forbidden> {
	const role = await roleOf(ctx.db, seatId);
	if (!role) return { ok: false, reason: "not_found" };
	if (!mayManage(actor.role, role)) return forbidden;
	return closeSeat(ctx, seatId, terminationDate);
}

async function roleOf(db: Db, seatId: string): Promise<SeatRole | null> {
	const [seat] = await db
		.select({ role: user.role })
		.from(user)
		.where(eq(user.id, seatId))
		.limit(1);
	// a recruit's sign-in is no seat to manage
	return seat && isSeatRole(seat.role) ? seat.role : null;
}
