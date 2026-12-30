import type { BetterAuthClientPlugin } from "better-auth/client";
import {
	emailOTPClient,
	inferAdditionalFields,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "./auth.server";
import type { recruitSignUp } from "./recruit-sign-up";
import type { seatClaim } from "./seat-claim";

const seatClaimClient = () =>
	({
		id: "seat-claim",
		$InferServerPlugin: {} as ReturnType<typeof seatClaim>,
	}) satisfies BetterAuthClientPlugin;

const recruitSignUpClient = () =>
	({
		id: "recruit-sign-up",
		$InferServerPlugin: {} as ReturnType<typeof recruitSignUp>,
	}) satisfies BetterAuthClientPlugin;

/**
 * browser client, same origin as /api/auth.
 * claim: `seatClaim.accept({ token })`, then for google `linkSocial({ provider, callbackURL })`.
 * sign in: `signIn.social({ provider, callbackURL })`, or `emailOtp.sendVerificationOtp({ email, type: "sign-in" })`
 * then `signIn.emailOtp({ email, otp })`. errors: `signInErrorSentence(error.code)` from ./errors
 * profile: `updateUser({ name, mobile })` — the seat's own details; email is read-only. a recruit
 * may correct their name only: a mobile or an image is refused with RECRUIT_FIELD_NOT_ALLOWED.
 * recruit sign-up: `recruit.signUp({ name, email, facebook, link, via })`, `link` the join token,
 * answers `{ ok: true }` or `{ ok: false, reason: "unknown_agent" | "already_signed_up" }`; all but
 * unknown_agent email the address the usual sign-in code and link, and /signed-in sends a recruit
 * on to /recruit.
 */
export const authClient = createAuthClient({
	// infer only types the seat fields; what may be written is the server's input flag
	plugins: [
		inferAdditionalFields<Auth>(),
		emailOTPClient(),
		seatClaimClient(),
		recruitSignUpClient(),
	],
});
