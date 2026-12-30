import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import type { Db } from "@/db/client";
import { manilaDate } from "@/lib/manila-day";
import { recruitSignUpInput } from "./recruit-inputs";
import { signUpRecruit } from "./recruits.server";

export const RECRUIT_SIGN_UP_PATH = "/recruit/sign-up";

/**
 * the one way a recruit's sign-in comes to exist: `emailOTP` refuses sign-up, and every other
 * `user` row is a seat. an auth endpoint rather than a server function so the rate limit's
 * `customRules` reach it
 */
export function recruitSignUp(db: Db) {
	return {
		id: "recruit-sign-up",
		endpoints: {
			signUpRecruit: createAuthEndpoint(
				RECRUIT_SIGN_UP_PATH,
				{ method: "POST", body: recruitSignUpInput },
				async (ctx) => {
					const sendVerificationOTP =
						ctx.context.getPlugin("email-otp")?.endpoints.sendVerificationOTP;
					if (!sendVerificationOTP)
						throw new Error("emailOTP is not registered");
					const result = await signUpRecruit(
						{
							db,
							today: manilaDate(),
							sendSignIn: (email) =>
								sendVerificationOTP({
									...ctx,
									body: { email, type: "sign-in" },
								}),
						},
						ctx.body,
					);
					return ctx.json(result);
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
