import { type BetterAuthOptions, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { fillSignIn } from "emails/fill";
import type { Db } from "@/db/client";
import { agent, user } from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import { PHOTO_URL_PREFIX } from "@/photo/photo-inputs";
import { isPhotoKeyOf } from "@/photo/photo-store.server";
import type { AuthEnv } from "./env";
import { emailBrand, type Mailer, sendEmail } from "./mailer";
import {
	EMAIL_CODE_TTL_SECONDS,
	EMAIL_CODE_WRONG_ENTRIES,
	EMAIL_SIGN_IN_PATH,
	SIGN_IN_PATH,
} from "./paths";
import { RECRUIT_SIGN_UP_PATH, recruitSignUp } from "./recruit-sign-up";
import { seatClaim } from "./seat-claim";
import { servesOn } from "./seat-rules";

export interface AuthDeps {
	env: AuthEnv;
	db: Db;
	/** defaults to SMTP from env, or the log when SMTP_HOST is unset */
	mailer?: Mailer;
	/** keeps sign-in email sending after the response; awaited in the request when absent */
	waitUntil?: (promise: Promise<unknown>) => void;
}

export type Auth = ReturnType<typeof createAuth>;

export function createAuth({ env, db, mailer, waitUntil }: AuthDeps) {
	return betterAuth({
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		trustedOrigins: [env.BETTER_AUTH_URL],
		database: drizzleAdapter(db, { provider: "sqlite" }),
		// no cookie cache: closeSeat and a recruit's conversion delete session rows and must end them
		// on the next request
		session: {
			expiresIn: 7 * 24 * 60 * 60,
			updateAge: 24 * 60 * 60,
			// freshness is measured from the session's createdAt, which updateAge never moves, so a
			// 7-day session fails it for six days of seven: it would refuse all but a day-one unlink
			freshAge: 0,
		},
		rateLimit: {
			// better auth enables it only when NODE_ENV is production, which workers never set.
			// memory storage: per isolate, so a bound on bursts rather than a global count
			enabled: true,
			customRules: {
				"/email-otp/send-verification-otp": { window: 60, max: 3 },
				"/sign-in/email-otp": { window: 60, max: 10 },
				"/seat-claim/accept": { window: 60, max: 10 },
				// the one public write: a caller spread over isolates meets a fresh bucket in each
				[RECRUIT_SIGN_UP_PATH]: { window: 60, max: 3 },
			},
		},
		advanced: {
			ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
			...(waitUntil && { backgroundTasks: { handler: waitUntil } }),
		},
		user: {
			additionalFields: {
				// seats are written by seats.server.ts, never by a sign-in request
				role: { type: "string", required: true, input: false },
				status: { type: "string", required: true, input: false },
				agentCode: {
					type: "string",
					required: false,
					input: false,
					unique: true,
				},
				// the agent types their own mobile; the three above are never theirs to set
				mobile: { type: "string", required: false, input: true },
			},
		},
		databaseHooks: {
			user: {
				update: {
					before: async (data, ctx) => {
						const signedIn = ctx?.context.session?.user;
						if (signedIn?.role === "recruit") {
							assertRecruitHoldsNoPhoneOrImage(data);
						}
						// google never writes `image` here: overrideUserInfoOnSignIn and
						// updateUserInfoOnLink are unset. that keeps the sessionless callback, which
						// skips the recruit check above, from giving a recruit google's picture
						assertImageIsOurs(data, signedIn?.id);
						return { data };
					},
				},
			},
			// every sign-in method ends in a session; only an active seat or recruit gets one
			session: {
				create: {
					before: async (session) => {
						await assertMaySignIn(db, session.userId);
						return { data: session };
					},
				},
			},
		},
		socialProviders: socialProviders(env),
		account: {
			// a provider account reaches a seat only through linkSocial after the claim link
			accountLinking: {
				disableImplicitLinking: true,
				// the seat's email and the google account's need not match: nothing is matched on email alone
				allowDifferentEmails: true,
				trustedProviders: ["google"],
				// the last account row can go: the emailed code resolves the seat by email and
				// reads no account row, so unlinking google locks nobody out
				allowUnlinkingAll: true,
			},
		},
		plugins: [
			emailOTP({
				expiresIn: EMAIL_CODE_TTL_SECONDS,
				allowedAttempts: EMAIL_CODE_WRONG_ENTRIES,
				disableSignUp: true,
				storeOTP: "hashed",
				async sendVerificationOTP({ email, otp, type }) {
					if (type !== "sign-in") return;
					const link = new URL(EMAIL_SIGN_IN_PATH, env.BETTER_AUTH_URL);
					link.searchParams.set("email", email);
					link.searchParams.set("code", otp);
					// a failed send is logged in sendEmail; better auth answers ok either way
					await sendEmail({ env, mailer }, "sign-in", {
						to: email,
						...fillSignIn({
							...emailBrand(env),
							code: otp,
							link: link.toString(),
							expiresInMinutes: EMAIL_CODE_TTL_SECONDS / 60,
						}),
					});
				},
			}),
			seatClaim(db),
			recruitSignUp(db),
		],
		onAPIError: { errorURL: `${env.BETTER_AUTH_URL}${SIGN_IN_PATH}` },
	});
}

/**
 * an active seat or recruit may sign in, while its agent serves; the refusals name seats, the only
 * rows that are ever not active
 */
async function assertMaySignIn(db: Db, userId: string) {
	const [signIn] = await db
		.select({ status: user.status, terminationDate: agent.terminationDate })
		.from(user)
		.leftJoin(agent, eq(agent.agentCode, user.agentCode))
		.where(eq(user.id, userId))
		.limit(1);
	if (
		signIn?.status === "active" &&
		servesOn(signIn.terminationDate, manilaDate())
	) {
		return;
	}
	if (signIn?.status === "invited") {
		throw new APIError("FORBIDDEN", {
			code: "SEAT_NOT_CLAIMED",
			message: "Open the invite link first.",
		});
	}
	throw new APIError("FORBIDDEN", {
		code: "SEAT_CLOSED",
		message: "This seat is closed.",
	});
}

/** the app holds no phone and no image of a recruit; the columns exist for agents */
function assertRecruitHoldsNoPhoneOrImage(update: {
	mobile?: unknown;
	image?: unknown;
}) {
	if (update.mobile == null && update.image == null) return;
	throw new APIError("FORBIDDEN", {
		code: "RECRUIT_FIELD_NOT_ALLOWED",
		message: "A recruit's sign-in holds no mobile and no image.",
	});
}

/**
 * a seat's image is rendered as its avatar, so it may only be a photo this app stored for the
 * writing seat, or none. the hook is not told whose row it writes, so a photo path is held to the
 * session's user, and a write with no session carries no image
 */
function assertImageIsOurs(
	update: { image?: unknown },
	sessionUserId: string | undefined,
) {
	const { image } = update;
	if (image == null) return;
	if (
		typeof image === "string" &&
		image.startsWith(PHOTO_URL_PREFIX) &&
		sessionUserId &&
		isPhotoKeyOf(image.slice(PHOTO_URL_PREFIX.length), sessionUserId)
	) {
		return;
	}
	throw new APIError("FORBIDDEN", {
		code: "IMAGE_NOT_ALLOWED",
		message: "A photo is uploaded here.",
	});
}

function socialProviders(env: AuthEnv): BetterAuthOptions["socialProviders"] {
	return {
		...(env.GOOGLE_CLIENT_ID &&
			env.GOOGLE_CLIENT_SECRET && {
				google: {
					clientId: env.GOOGLE_CLIENT_ID,
					clientSecret: env.GOOGLE_CLIENT_SECRET,
					disableSignUp: true,
				},
			}),
	};
}
