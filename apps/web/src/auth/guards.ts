import { redirect } from "@tanstack/react-router";
import type { SeatRole } from "@/db/schema";
import { SIGN_IN_PATH } from "./paths";

// a session exists only for an active seat or recruit: session creation refuses the rest, closeSeat
// deletes them. a recruit's session is no seat — getCurrentSeat answers null for it
type SignedIn = { seat: { role: SeatRole } };
type SignedInRecruit = { recruit: unknown };

const UM_ONLY = "um-only";

/** lets a visitor into `/agent/*` or the um area at the site root, or names why not */
export function guardArea<T extends SignedIn>(
	area: "agent" | "um",
	signedIn: T | null,
) {
	if (!signedIn) return { redirectTo: SIGN_IN_PATH } as const;
	if (area === "um" && signedIn.seat.role === "agent") {
		return { refused: UM_ONLY } as const;
	}
	return { signedIn };
}

/** where a visitor lands right after signing in */
export function homePath(signedIn: SignedIn | SignedInRecruit | null) {
	if (!signedIn) return SIGN_IN_PATH;
	if ("recruit" in signedIn) return "/recruit";
	if (signedIn.seat.role === "agent") return "/agent";
	return "/";
}

/** `beforeLoad` side of sign-in: a visitor already signed in is sent on to their own home */
export function forwardSignedIn(signedIn: SignedIn | SignedInRecruit | null) {
	if (signedIn) throw redirect({ to: homePath(signedIn) });
}

/**
 * `beforeLoad` for `/recruit`: lets the recruit in, else throws the redirect to the visitor's own
 * home. the seat is read only when there is no recruit, sparing a recruit's visit the second read
 */
export async function enterRecruitArea<T extends SignedInRecruit>(
	signedIn: T | null,
	readSeat: () => Promise<SignedIn | null>,
): Promise<T> {
	if (signedIn) return signedIn;
	throw redirect({ to: homePath(await readSeat()) });
}

/** `beforeLoad` side of `guardArea`: throws the redirect or the um-only refusal, else returns the visitor */
export function enterArea<T extends SignedIn>(
	area: "agent" | "um",
	signedIn: T | null,
): T {
	const guard = guardArea(area, signedIn);
	if (guard.redirectTo) throw redirect({ to: guard.redirectTo });
	if (guard.refused) throw new Error(UM_ONLY);
	return guard.signedIn;
}

/** true for what `enterArea` throws at an agent in the um area; the layout's error boundary renders it */
export function isUmOnlyRefusal(error: unknown) {
	return error instanceof Error && error.message === UM_ONLY;
}
