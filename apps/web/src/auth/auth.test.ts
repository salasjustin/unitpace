import type { BetterAuthOptions } from "better-auth";
import { eq } from "drizzle-orm";
import { fillSeatInvite, fillSignIn } from "emails/fill";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { ensureAgentRow } from "@/db/agent";
import { createDb, type Db } from "@/db/client";
import { account, agent, recruit, user } from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import { monthOf } from "@/lib/manila-month";
import { ensureJoinLink } from "@/recruit/join-link.server";
import { readMyRecruitsAs } from "@/recruit/my-recruits.server";
import { setRecruitAgentCode } from "@/recruit/recruit-record.server";
import { readRecruitmentFunnel } from "@/recruit/recruitment-funnel.server";
import { startD1 } from "@/testing/d1";
import { unit } from "@/unit";
import { createAuth } from "./auth.server";
import type { AuthEnv } from "./env";
import { homePath } from "./guards";
import type { EmailMessage } from "./mailer";
import { convertRecruitToAgent } from "./recruit-conversion.server";
import {
	getCurrentRecruit,
	inviterByLink,
	signUpRecruit,
} from "./recruits.server";
import {
	closeSeat,
	createInvite,
	getCurrentSeat,
	readClaimToken,
	resendInvite,
} from "./seats.server";

const origin = "http://localhost:5173";
let d1: Awaited<ReturnType<typeof startD1>>;

beforeAll(async () => {
	d1 = await startD1();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

// rate limits bucket by client address in a store shared across instances; one address per test
let clientCount = 0;
let clientIp = "";

function setup() {
	clientCount += 1;
	clientIp = `198.51.100.${clientCount}`;
	const env: AuthEnv = {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: origin,
		GOOGLE_CLIENT_ID: "google-client",
		GOOGLE_CLIENT_SECRET: "google-secret",
	};
	const outbox: EmailMessage[] = [];
	const ctx = {
		env,
		db: createDb(d1.d1),
		mailer: async (m: EmailMessage) => {
			outbox.push(m);
		},
	};
	return { ctx, auth: createAuth(ctx), outbox };
}

type Auth = ReturnType<typeof createAuth>;

function cookieHeader(res: Response) {
	return res.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
}

function base64url(value: unknown) {
	return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** google's token endpoint answers with an id token for this profile */
function stubGoogle(profile: { sub: string; email: string }) {
	const realFetch = globalThis.fetch;
	const idToken = [
		base64url({ alg: "RS256", typ: "JWT" }),
		base64url({
			iss: "https://accounts.google.com",
			aud: "google-client",
			email_verified: true,
			name: "Someone",
			exp: Math.floor(Date.now() / 1000) + 3600,
			...profile,
		}),
		"sig",
	].join(".");
	vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url.startsWith("https://oauth2.googleapis.com/token")) {
			return Promise.resolve(
				Response.json({
					access_token: "access",
					id_token: idToken,
					token_type: "Bearer",
					expires_in: 3600,
				}),
			);
		}
		return realFetch(input, init);
	});
}

let seatCount = 0;

async function invite(
	ctx: Parameters<typeof createInvite>[0],
	outbox: EmailMessage[],
) {
	seatCount += 1;
	const name = `Agent ${seatCount}`;
	const email = `agent${seatCount}@example.com`;
	const agentCode = `7100${String(seatCount).padStart(4, "0")}`;
	const result = await createInvite(ctx, {
		name,
		email,
		agentCode,
		role: "agent",
	});
	if (!result.ok) throw new Error(result.reason);
	return {
		seatId: result.seatId,
		name,
		email,
		agentCode,
		token: lastClaimToken(outbox),
	};
}

function lastClaimToken(outbox: EmailMessage[]) {
	const text = outbox.at(-1)?.text ?? "";
	return text.match(/[?&]token=([\w-]+)/)?.[1] ?? "";
}

async function claim(auth: Auth, token: string) {
	return auth.handler(
		new Request(`${origin}/api/auth/seat-claim/accept`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				"cf-connecting-ip": clientIp,
			},
			body: JSON.stringify({ token }),
		}),
	);
}

const agentRow = async (db: Db, agentCode: string) => {
	const [row] = await db
		.select()
		.from(agent)
		.where(eq(agent.agentCode, agentCode));
	return row;
};

const seatRow = async (db: Db, seatId: string) => {
	const [row] = await db.select().from(user).where(eq(user.id, seatId));
	return row;
};

async function sessionSeat(auth: Auth, cookie: string) {
	const session = await auth.api.getSession({
		headers: new Headers({ cookie }),
	});
	return session?.user.id ?? null;
}

/** runs the google redirect round trip; returns the final redirect location */
async function signInWithGoogle(
	auth: Auth,
	cookie = "",
	path = "/sign-in/social",
) {
	const start = await auth.handler(
		new Request(`${origin}/api/auth${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				cookie,
				"cf-connecting-ip": clientIp,
			},
			body: JSON.stringify({ provider: "google", callbackURL: "/" }),
		}),
	);
	const { url } = (await start.json()) as { url: string };
	const state = new URL(url).searchParams.get("state") ?? "";
	const stateCookie = cookieHeader(start);
	const callback = await auth.handler(
		new Request(
			`${origin}/api/auth/callback/google?code=code&state=${encodeURIComponent(state)}`,
			{
				headers: {
					cookie: [cookie, stateCookie].filter(Boolean).join("; "),
					"cf-connecting-ip": clientIp,
				},
			},
		),
	);
	return {
		location: callback.headers.get("location") ?? "",
		cookie: cookieHeader(callback),
	};
}

describe("google sign-in", () => {
	it("refuses a google account that never came through an invite", async () => {
		const { auth } = setup();
		stubGoogle({ sub: "g-stranger", email: "stranger@example.com" });

		const { location } = await signInWithGoogle(auth);

		expect(new URL(location, origin).searchParams.get("error")).toBe(
			"signup_disabled",
		);
	});

	it("refuses a google account whose email matches a claimed seat", async () => {
		const { ctx, auth, outbox } = setup();
		const { email, token } = await invite(ctx, outbox);
		await claim(auth, token);
		stubGoogle({ sub: "g-same-email", email });

		const { location, cookie } = await signInWithGoogle(auth);

		expect(new URL(location, origin).searchParams.get("error")).toBe(
			"account_not_linked",
		);
		expect(await sessionSeat(auth, cookie)).toBeNull();
	});
});

const refusingMailer = async () => {
	throw new Error("550 mailbox unavailable");
};

describe("invite email", () => {
	it("emails the claim link as the seat invite template", async () => {
		const { ctx, outbox } = setup();
		const { email, token } = await invite(ctx, outbox);

		expect(outbox.at(-1)).toEqual({
			to: email,
			...fillSeatInvite({
				unitName: unit.name,
				senderName: unit.name,
				name: `Agent ${seatCount}`,
				link: `${origin}/claim?token=${token}`,
				expiresInDays: 7,
			}),
		});
	});

	it("answers email_failed, with the seat, when the invite email can't be sent", async () => {
		const { ctx } = setup();
		vi.spyOn(console, "error").mockImplementation(() => {});

		const result = await createInvite(
			{ ...ctx, mailer: refusingMailer },
			{
				name: "Remedios Cabral",
				email: "remedios.cabral@example.com",
				agentCode: "71009901",
				role: "agent",
			},
		);

		expect(result).toEqual({
			ok: false,
			reason: "email_failed",
			seatId: expect.any(String),
		});
	});

	it("answers email_failed when a resent invite can't be sent", async () => {
		const { ctx, outbox } = setup();
		const { seatId } = await invite(ctx, outbox);
		vi.spyOn(console, "error").mockImplementation(() => {});

		const result = await resendInvite(
			{ ...ctx, mailer: refusingMailer },
			seatId,
		);

		expect(result).toEqual({ ok: false, reason: "email_failed" });
	});
});

describe("claim link", () => {
	it("signs in to the seat once and is refused the second time", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);

		const first = await claim(auth, token);
		const second = await claim(auth, token);

		expect(await sessionSeat(auth, cookieHeader(first))).toBe(seatId);
		expect(second.status).toBe(400);
		expect(((await second.json()) as { code: string }).code).toBe(
			"CLAIM_LINK_INVALID",
		);
	});

	it("stops working when the invite is resent, and the new link works", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token: oldToken } = await invite(ctx, outbox);

		await resendInvite(ctx, seatId);
		const newToken = lastClaimToken(outbox);

		expect(newToken).not.toBe(oldToken);
		expect((await claim(auth, oldToken)).status).toBe(400);
		const claimed = await claim(auth, newToken);
		expect(await sessionSeat(auth, cookieHeader(claimed))).toBe(seatId);
	});
});

describe("claiming with google", () => {
	it("links the google account to the seat, and google signs in to it later", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const claimed = cookieHeader(await claim(auth, token));
		stubGoogle({ sub: "g-linked", email: "personal.gmail@example.org" });

		await signInWithGoogle(auth, claimed, "/link-social");
		const later = await signInWithGoogle(auth);

		expect(await sessionSeat(auth, later.cookie)).toBe(seatId);
	});
});

/** a claimed seat with google linked: the google row is its only account row */
async function googleLinkedSeat(
	ctx: Parameters<typeof createInvite>[0],
	auth: Auth,
	outbox: EmailMessage[],
) {
	const seat = await invite(ctx, outbox);
	const cookie = cookieHeader(await claim(auth, seat.token));
	stubGoogle({
		sub: `g-${seat.seatId}`,
		email: `personal${seatCount}@example.org`,
	});
	await signInWithGoogle(auth, cookie, "/link-social");
	return { ...seat, cookie };
}

const accountRows = (db: Db, seatId: string) =>
	db.select().from(account).where(eq(account.userId, seatId));

const day = 24 * 60 * 60_000;

describe("disconnecting google", () => {
	it("removes the account row that was the seat's only one", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, cookie } = await googleLinkedSeat(ctx, auth, outbox);
		const linked = await accountRows(ctx.db, seatId);
		expect(linked).toHaveLength(1);

		const res = await post(
			auth,
			"/unlink-account",
			{ accountId: linked[0]?.id },
			cookie,
		);

		expect(res.status).toBe(200);
		expect(await accountRows(ctx.db, seatId)).toEqual([]);
	});

	it("leaves the seat signing in with an emailed code", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email, cookie } = await googleLinkedSeat(ctx, auth, outbox);
		const linked = await accountRows(ctx.db, seatId);
		await post(auth, "/unlink-account", { accountId: linked[0]?.id }, cookie);
		expect(await accountRows(ctx.db, seatId)).toEqual([]);

		const code = await sendCode(auth, outbox, email);
		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(await sessionSeat(auth, cookieHeader(res))).toBe(seatId);
	});

	it("takes a session days old, not only a fresh one", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, cookie } = await googleLinkedSeat(ctx, auth, outbox);
		const linked = await accountRows(ctx.db, seatId);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + 3 * day);

		const res = await post(
			auth,
			"/unlink-account",
			{ accountId: linked[0]?.id },
			cookie,
		);

		expect(res.status).toBe(200);
	});
});

function post(auth: Auth, path: string, body: unknown, cookie = "") {
	return auth.handler(
		new Request(`${origin}/api/auth${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				cookie,
				"cf-connecting-ip": clientIp,
			},
			body: JSON.stringify(body),
		}),
	);
}

/** sends a sign-in email; returns its code, after checking the link carries the same code */
async function sendCode(auth: Auth, outbox: EmailMessage[], email: string) {
	const sent = outbox.length;
	await post(auth, "/email-otp/send-verification-otp", {
		email,
		type: "sign-in",
	});
	expect(outbox).toHaveLength(sent + 1);
	return signInCodeIn(outbox.at(-1), email);
}

/** a sign-in email's code, after checking its link carries the same code and address */
function signInCodeIn(message: EmailMessage | undefined, email: string) {
	const text = message?.text ?? "";
	const code = text.match(/\b(\d{6})\b/)?.[1] ?? "";
	const link = new URL(text.match(/https?:\/\/\S+/)?.[0] ?? "");
	expect(link.pathname).toBe("/sign-in/email");
	expect(link.searchParams.get("code")).toBe(code);
	expect(link.searchParams.get("email")).toBe(email);
	return code;
}

async function claimedSeat(
	ctx: Parameters<typeof createInvite>[0],
	auth: Auth,
	outbox: EmailMessage[],
) {
	const seat = await invite(ctx, outbox);
	await claim(auth, seat.token);
	return seat;
}

const minute = 60_000;

describe("emailed sign-in code", () => {
	it("works at minute 14", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email } = await claimedSeat(ctx, auth, outbox);
		vi.useFakeTimers({ toFake: ["Date"] });
		const code = await sendCode(auth, outbox, email);

		vi.setSystemTime(Date.now() + 14 * minute);
		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(await sessionSeat(auth, cookieHeader(res))).toBe(seatId);
	});

	it("is refused at minute 16, and a fresh code then works", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email } = await claimedSeat(ctx, auth, outbox);
		vi.useFakeTimers({ toFake: ["Date"] });
		const stale = await sendCode(auth, outbox, email);

		vi.setSystemTime(Date.now() + 16 * minute);
		const refused = await post(auth, "/sign-in/email-otp", {
			email,
			otp: stale,
		});
		const fresh = await sendCode(auth, outbox, email);
		const accepted = await post(auth, "/sign-in/email-otp", {
			email,
			otp: fresh,
		});

		expect(((await refused.json()) as { code: string }).code).toBe(
			"OTP_EXPIRED",
		);
		expect(await sessionSeat(auth, cookieHeader(accepted))).toBe(seatId);
	});

	it("refuses the correct code after 5 wrong entries", async () => {
		const { ctx, auth, outbox } = setup();
		const { email } = await claimedSeat(ctx, auth, outbox);
		const code = await sendCode(auth, outbox, email);
		const wrong = code === "000000" ? "111111" : "000000";

		for (let i = 0; i < 5; i++) {
			await post(auth, "/sign-in/email-otp", { email, otp: wrong });
		}
		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(((await res.json()) as { code: string }).code).toBe(
			"TOO_MANY_ATTEMPTS",
		);
	});

	it("still accepts the correct code after 4 wrong entries", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email } = await claimedSeat(ctx, auth, outbox);
		const code = await sendCode(auth, outbox, email);
		const wrong = code === "000000" ? "111111" : "000000";

		for (let i = 0; i < 4; i++) {
			await post(auth, "/sign-in/email-otp", { email, otp: wrong });
		}
		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(await sessionSeat(auth, cookieHeader(res))).toBe(seatId);
	});
});

describe("sign-in code requests", () => {
	it("refuses a fourth request for the same address within a minute", async () => {
		const { ctx, auth, outbox } = setup();
		const { email } = await claimedSeat(ctx, auth, outbox);
		const request = () =>
			auth.handler(
				new Request(`${origin}/api/auth/email-otp/send-verification-otp`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						origin,
						"cf-connecting-ip": clientIp,
					},
					body: JSON.stringify({ email, type: "sign-in" }),
				}),
			);

		for (let i = 0; i < 3; i++) await request();
		const fourth = await request();

		expect(fourth.status).toBe(429);
	});

	it("emails the code and link as the sign-in template", async () => {
		const { ctx, auth, outbox } = setup();
		const { email } = await claimedSeat(ctx, auth, outbox);
		const code = await sendCode(auth, outbox, email);
		const link = `${origin}/sign-in/email?email=${encodeURIComponent(email)}&code=${code}`;

		expect(outbox.at(-1)).toEqual({
			to: email,
			...fillSignIn({
				unitName: unit.name,
				senderName: unit.name,
				code,
				link,
				expiresInMinutes: 15,
			}),
		});
	});
});

describe("the agent row an invited seat points at", () => {
	it("lands the appointment date given with the invite", async () => {
		const { ctx } = setup();
		const agentCode = "7300001";

		await createInvite(ctx, {
			name: "Teresita Villamor",
			email: "teresita@example.com",
			agentCode,
			role: "agent",
			appointmentDate: "2021-09-06",
		});

		expect(await agentRow(ctx.db, agentCode)).toMatchObject({
			appointmentDate: "2021-09-06",
			terminationDate: null,
		});
	});

	it("leaves a brand-new code's appointment date empty when the invite carries none", async () => {
		const { ctx } = setup();
		const agentCode = "7300002";

		await createInvite(ctx, {
			name: "Joel Bautista",
			email: "renato@example.com",
			agentCode,
			role: "agent",
		});

		expect(await agentRow(ctx.db, agentCode)).toMatchObject({
			appointmentDate: null,
		});
	});

	it("keeps an imported code's appointment date when the invite carries none", async () => {
		const { ctx } = setup();
		const agentCode = "7300011";
		// the code came off a prism import years after the carrier appointed them
		await ctx.db
			.insert(agent)
			.values({ agentCode, appointmentDate: "2019-03-04" });

		await createInvite(ctx, {
			name: "Imelda Cruz",
			email: "imelda@example.com",
			agentCode,
			role: "agent",
		});

		expect(await agentRow(ctx.db, agentCode)).toMatchObject({
			appointmentDate: "2019-03-04",
		});
	});

	it("leaves it as it was when the invite sends the date the carrier gave", async () => {
		const { ctx } = setup();
		const agentCode = "7300012";
		await ctx.db
			.insert(agent)
			.values({ agentCode, appointmentDate: "2019-03-04" });

		await createInvite(ctx, {
			name: "Rosario Lim",
			email: "rosario@example.com",
			agentCode,
			role: "agent",
			appointmentDate: "2019-03-04",
		});

		expect(await agentRow(ctx.db, agentCode)).toMatchObject({
			appointmentDate: "2019-03-04",
		});
	});

	it("is absent for an admin who carries no code, and the seat still lands", async () => {
		const { ctx } = setup();
		const before = await ctx.db.select().from(agent);

		const result = await createInvite(ctx, {
			name: "Alma Reyes",
			email: "alma@example.com",
			agentCode: null,
			role: "admin",
		});

		expect(result.ok).toBe(true);
		expect(await ctx.db.select().from(agent)).toEqual(before);
	});
});

describe("closed seat", () => {
	it("ends the seat's sessions", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const signedIn = cookieHeader(await claim(auth, token));

		await closeSeat(ctx, seatId);

		expect(await sessionSeat(auth, signedIn)).toBeNull();
	});

	it("dates the departure on the agent row the seat points at", async () => {
		const { ctx } = setup();
		const agentCode = "7300003";
		await createInvite(ctx, {
			name: "Nadia Lucero",
			email: "nadia@example.com",
			agentCode,
			role: "agent",
			appointmentDate: "2021-09-06",
		});
		const [seat] = await ctx.db
			.select({ id: user.id })
			.from(user)
			.where(eq(user.agentCode, agentCode));

		await closeSeat(ctx, seat?.id ?? "", "2026-09-30");

		expect(await agentRow(ctx.db, agentCode)).toMatchObject({
			appointmentDate: "2021-09-06",
			terminationDate: "2026-09-30",
		});
	});

	it("closes an admin seat carrying no code, with no agent row to date", async () => {
		const { ctx } = setup();
		const invited = await createInvite(ctx, {
			name: "Ruby Tan",
			email: "ruby@example.com",
			agentCode: null,
			role: "admin",
		});
		if (!invited.ok) throw new Error(invited.reason);
		const before = await ctx.db.select().from(agent);

		expect(await closeSeat(ctx, invited.seatId, "2026-09-30")).toEqual({
			ok: true,
		});
		expect(await ctx.db.select().from(agent)).toEqual(before);
	});

	it("refuses a correct sign-in code", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email } = await claimedSeat(ctx, auth, outbox);
		const code = await sendCode(auth, outbox, email);

		await closeSeat(ctx, seatId);
		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(((await res.json()) as { code: string }).code).toBe("SEAT_CLOSED");
		expect(await sessionSeat(auth, cookieHeader(res))).toBeNull();
	});
});

describe("invited seat", () => {
	it("refuses a correct sign-in code before the invite link is opened", async () => {
		const { ctx, auth, outbox } = setup();
		const { email } = await invite(ctx, outbox);
		const code = await sendCode(auth, outbox, email);

		const res = await post(auth, "/sign-in/email-otp", { email, otp: code });

		expect(((await res.json()) as { code: string }).code).toBe(
			"SEAT_NOT_CLAIMED",
		);
	});
});

describe("a seat still open whose agent's service has ended", () => {
	/** a claimed seat's agent row dated to leave `days` from today, as a prism pull does before the um closes the seat */
	async function departing(days: number) {
		const { ctx, auth, outbox } = setup();
		const seat = await claimedSeat(ctx, auth, outbox);
		await ctx.db
			.update(agent)
			.set({ terminationDate: manilaDate(new Date(Date.now() + days * day)) })
			.where(eq(agent.agentCode, seat.agentCode));
		const code = await sendCode(auth, outbox, seat.email);
		const res = await post(auth, "/sign-in/email-otp", {
			email: seat.email,
			otp: code,
		});
		return { ctx, auth, res };
	}

	it("refuses a correct sign-in code the day after the departure date", async () => {
		const { auth, res } = await departing(-1);

		expect(((await res.json()) as { code: string }).code).toBe("SEAT_CLOSED");
		expect(await sessionSeat(auth, cookieHeader(res))).toBeNull();
	});

	it("still signs in on the departure date itself, its last day served", async () => {
		const { ctx, auth, res } = await departing(0);

		expect(res.ok).toBe(true);
		expect(
			await getCurrentSeat(
				auth,
				ctx.db,
				new Headers({ cookie: cookieHeader(res) }),
			),
		).not.toBeNull();
	});
});

describe("readClaimToken", () => {
	it("shows the invited seat without using the link up", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, email, token } = await invite(ctx, outbox);

		const seat = await readClaimToken(ctx, token);
		const claimed = await claim(auth, token);

		expect(seat).toMatchObject({ seatId, email, name: expect.any(String) });
		expect(await sessionSeat(auth, cookieHeader(claimed))).toBe(seatId);
	});

	it("is null once the link is used", async () => {
		const { ctx, auth, outbox } = setup();
		const { token } = await invite(ctx, outbox);
		await claim(auth, token);

		expect(await readClaimToken(ctx, token)).toBeNull();
	});
});

describe("the seat's own details", () => {
	it("writes the name and mobile the agent typed on their own profile", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const cookie = cookieHeader(await claim(auth, token));

		await post(
			auth,
			"/update-user",
			{ name: "Rina Santos", mobile: "0917 555 0101" },
			cookie,
		);

		expect(await seatRow(ctx.db, seatId)).toMatchObject({
			name: "Rina Santos",
			mobile: "0917 555 0101",
		});
	});

	it("carries no mobile until the agent types one", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		await claim(auth, token);

		expect(await seatRow(ctx.db, seatId)).toMatchObject({ mobile: null });
	});

	it("refuses the whole write when the body reaches for the seat's role", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const cookie = cookieHeader(await claim(auth, token));
		const before = await seatRow(ctx.db, seatId);

		const res = await post(
			auth,
			"/update-user",
			{ name: "Rina Santos", role: "um", mobile: "0917 555 0101" },
			cookie,
		);

		expect(res.status).toBe(400);
		expect(((await res.json()) as { code: string }).code).toBe(
			"FIELD_NOT_ALLOWED",
		);
		expect(await seatRow(ctx.db, seatId)).toEqual(before);
	});

	it("refuses the write with no session", async () => {
		const { auth } = setup();

		const res = await post(auth, "/update-user", { mobile: "0917 555 0101" });

		expect(res.status).toBe(401);
	});
});

describe("the seat's photo", () => {
	/** a claimed seat writes `image` to itself; returns the refusal code, if any, and the stored image */
	async function writeOwnImage(image: (seatId: string) => string | null) {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const cookie = cookieHeader(await claim(auth, token));
		const res = await post(
			auth,
			"/update-user",
			{ image: image(seatId) },
			cookie,
		);
		const code = res.ok ? null : ((await res.json()) as { code: string }).code;
		return { code, stored: (await seatRow(ctx.db, seatId))?.image };
	}

	it("refuses an image served from anywhere else", async () => {
		const { code, stored } = await writeOwnImage(
			() => "https://tracker.example/pixel.gif",
		);

		expect(code).toBe("IMAGE_NOT_ALLOWED");
		expect(stored).toBeNull();
	});

	it("keeps a photo this app stored for the seat", async () => {
		const own = (seatId: string) =>
			`/api/photos/${seatId}/0f8c2a4e-5b1d-4c3e-9a7f-2d6b8e1c4a90.webp`;
		const { code, stored } = await writeOwnImage(own);

		expect(code).toBeNull();
		expect(stored).toMatch(/^\/api\/photos\/.+\.webp$/);
	});

	it("refuses another seat's photo", async () => {
		const { code, stored } = await writeOwnImage(
			() =>
				"/api/photos/someone-else/0f8c2a4e-5b1d-4c3e-9a7f-2d6b8e1c4a90.webp",
		);

		expect(code).toBe("IMAGE_NOT_ALLOWED");
		expect(stored).toBeNull();
	});

	it("refuses a path under the seat's own prefix that no upload wrote", async () => {
		const { code } = await writeOwnImage(
			(seatId) => `/api/photos/${seatId}/../someone-else/photo.webp`,
		);

		expect(code).toBe("IMAGE_NOT_ALLOWED");
	});

	it("refuses a google-hosted picture: the app never writes one", async () => {
		const { code, stored } = await writeOwnImage(
			() => "https://lh3.googleusercontent.com/a/ACg8ocJ-photo=s96-c",
		);

		expect(code).toBe("IMAGE_NOT_ALLOWED");
		expect(stored).toBeNull();
	});

	it("refuses a google look-alike host", async () => {
		const { code } = await writeOwnImage(
			() => "https://lh3.googleusercontent.com.tracker.example/a/photo",
		);

		expect(code).toBe("IMAGE_NOT_ALLOWED");
	});

	it("clears the photo", async () => {
		const { code, stored } = await writeOwnImage(() => null);

		expect(code).toBeNull();
		expect(stored).toBeNull();
	});
});

describe("getCurrentSeat", () => {
	it("returns the signed-in seat with its role", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, token } = await invite(ctx, outbox);
		const cookie = cookieHeader(await claim(auth, token));

		const seat = await getCurrentSeat(auth, ctx.db, new Headers({ cookie }));

		expect(seat).toMatchObject({ id: seatId, role: "agent", status: "active" });
	});

	it("is null without a session", async () => {
		const { ctx, auth } = setup();

		expect(await getCurrentSeat(auth, ctx.db, new Headers())).toBeNull();
	});

	it("is null for a live session once its agent's departure date has passed", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode, token } = await invite(ctx, outbox);
		const headers = new Headers({
			cookie: cookieHeader(await claim(auth, token)),
		});
		const dated = (days: number) =>
			ctx.db
				.update(agent)
				.set({ terminationDate: manilaDate(new Date(Date.now() + days * day)) })
				.where(eq(agent.agentCode, agentCode));

		await dated(0);
		expect(await getCurrentSeat(auth, ctx.db, headers)).not.toBeNull();
		await dated(-1);
		expect(await getCurrentSeat(auth, ctx.db, headers)).toBeNull();
	});
});

let recruitCount = 0;

function recruitSignUp(
	auth: Auth,
	body: { link: string; via?: "link" | "qr"; email?: string },
) {
	recruitCount += 1;
	return post(auth, "/recruit/sign-up", {
		name: `Recruit ${recruitCount}`,
		email: `recruit${recruitCount}@example.com`,
		via: "link",
		...body,
	});
}

const TODAY = "2026-09-24";

/** the agent's join token, as their recruits page makes it */
const joinTokenOf = (db: Db, agentCode: string) =>
	ensureJoinLink(db, agentCode, TODAY);

const usersWithEmail = (db: Db, email: string) =>
	db.select().from(user).where(eq(user.email, email));

const recruitsWithEmail = (db: Db, email: string) =>
	db
		.select({
			invitedBy: recruit.invitedBy,
			via: recruit.via,
			facebook: recruit.facebook,
		})
		.from(recruit)
		.innerJoin(user, eq(user.id, recruit.userId))
		.where(eq(user.email, email));

describe("recruit sign-up", () => {
	it("creates a recruit sign-in and record attributed to the seat whose link was used", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);

		const res = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, agentCode),
			via: "qr",
			email: "Lea.Recto@Example.com ",
		});

		expect(await res.json()).toEqual({ ok: true });
		const email = "lea.recto@example.com";
		expect(await usersWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ role: "recruit", status: "active" }),
		]);
		expect(await recruitsWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ invitedBy: agentCode, via: "qr" }),
		]);
	});

	it("creates nothing for a token no agent holds", async () => {
		const { ctx, auth, outbox } = setup();
		const email = "nobody.invited@example.com";

		const res = await recruitSignUp(auth, {
			link: "demo-join-link-79999999",
			email,
		});

		expect(await res.json()).toEqual({ ok: false, reason: "unknown_agent" });
		expect(await usersWithEmail(ctx.db, email)).toEqual([]);
		expect(outbox.filter((m) => m.to === email)).toEqual([]);
	});

	it("refuses a body naming the inviter by agent code, and writes nothing", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "by.code@example.com";
		const typed = { name: "Lea Recto", email, via: "link" };
		const sent = outbox.length;

		const named = await post(auth, "/recruit/sign-up", {
			...typed,
			invitedBy: agentCode,
		});
		const asLink = await post(auth, "/recruit/sign-up", {
			...typed,
			link: agentCode,
		});

		expect([named.status, asLink.status]).toEqual([400, 400]);
		expect(await usersWithEmail(ctx.db, email)).toEqual([]);
		expect(outbox.length).toBe(sent);
	});

	it("creates nothing for a closed seat's token", async () => {
		const { ctx, auth, outbox } = setup();
		const { seatId, agentCode } = await invite(ctx, outbox);
		await closeSeat(ctx, seatId);
		const email = "late.link@example.com";

		const res = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, agentCode),
			email,
		});

		expect(await res.json()).toEqual({ ok: false, reason: "unknown_agent" });
		expect(await usersWithEmail(ctx.db, email)).toEqual([]);
	});

	it("creates nothing for a seat still open whose agent's service has ended", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		// a prism pull dates the departure before the um closes the seat
		await ctx.db
			.update(agent)
			.set({ terminationDate: "2026-01-31" })
			.where(eq(agent.agentCode, agentCode));
		const email = "after.departure@example.com";

		const res = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, agentCode),
			email,
		});

		expect(await res.json()).toEqual({ ok: false, reason: "unknown_agent" });
		expect(await usersWithEmail(ctx.db, email)).toEqual([]);
	});

	it("keeps one recruit for an email signed up twice, and sends the sign-in link again", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "twice@example.com";
		const link = await joinTokenOf(ctx.db, agentCode);
		await recruitSignUp(auth, { link, email });
		const sent = outbox.length;

		const again = await recruitSignUp(auth, { link, email });

		expect(await again.json()).toEqual({
			ok: false,
			reason: "already_signed_up",
		});
		expect(await usersWithEmail(ctx.db, email)).toHaveLength(1);
		expect(await recruitsWithEmail(ctx.db, email)).toHaveLength(1);
		expect(outbox.slice(sent).map((m) => m.to)).toEqual([email]);
		expect(signInCodeIn(outbox.at(-1), email)).toMatch(/^\d{6}$/);
	});

	it("moves a recruit who never signed in to the newest link, and sends the sign-in link again", async () => {
		const { ctx, auth, outbox } = setup();
		const first = await invite(ctx, outbox);
		const newest = await invite(ctx, outbox);
		const email = "second.link@example.com";
		await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, first.agentCode),
			email,
		});
		const sent = outbox.length;

		const again = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, newest.agentCode),
			via: "qr",
			email,
		});

		expect(await again.json()).toEqual({
			ok: false,
			reason: "already_signed_up",
		});
		expect(await recruitsWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ invitedBy: newest.agentCode, via: "qr" }),
		]);
		expect(outbox.slice(sent).map((m) => m.to)).toEqual([email]);
	});

	it("keeps a signed-in recruit with the link they first used", async () => {
		const { ctx, auth, outbox } = setup();
		const { email, agentCode } = await signedInRecruit(ctx, auth, outbox);
		const later = await invite(ctx, outbox);

		const again = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, later.agentCode),
			via: "qr",
			email,
		});

		expect(await again.json()).toEqual({
			ok: false,
			reason: "already_signed_up",
		});
		expect(await recruitsWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ invitedBy: agentCode, via: "link" }),
		]);
	});

	it("never touches a seat's sign-in, claimed or not", async () => {
		const { ctx, auth, outbox } = setup();
		const inviter = await invite(ctx, outbox);
		const unclaimed = await invite(ctx, outbox);
		const before = await seatRow(ctx.db, unclaimed.seatId);

		const res = await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, inviter.agentCode),
			email: unclaimed.email,
		});

		expect(await res.json()).toEqual({
			ok: false,
			reason: "already_signed_up",
		});
		expect(await recruitsWithEmail(ctx.db, unclaimed.email)).toEqual([]);
		expect(await seatRow(ctx.db, unclaimed.seatId)).toEqual(before);
	});

	it("answers a sign-up that loses the race to its insert as already signed up", async () => {
		const { ctx, outbox } = setup();
		const first = await invite(ctx, outbox);
		const second = await invite(ctx, outbox);
		const email = "lost.race@example.com";
		const sentTo: string[] = [];
		const deps = {
			today: "2026-09-24",
			sendSignIn: async (to: string) => {
				sentTo.push(to);
			},
		};
		const body = {
			name: "Lea Recto",
			email,
			facebook: null,
			via: "link" as const,
		};
		const firstLink = await joinTokenOf(ctx.db, first.agentCode);
		const secondLink = await joinTokenOf(ctx.db, second.agentCode);
		let raced = false;
		// the rival sign-up lands after this one's reads and before its write
		const racing = new Proxy(ctx.db, {
			get(db, key) {
				if (key !== "batch" || raced) return Reflect.get(db, key, db);
				return async (...args: Parameters<Db["batch"]>) => {
					raced = true;
					await signUpRecruit({ ...deps, db }, { ...body, link: firstLink });
					return db.batch(...args);
				};
			},
		});

		const result = await signUpRecruit(
			{ ...deps, db: racing },
			{ ...body, link: secondLink },
		);

		expect(raced).toBe(true);
		expect(result).toEqual({ ok: false, reason: "already_signed_up" });
		expect(await usersWithEmail(ctx.db, email)).toHaveLength(1);
		expect(await recruitsWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ invitedBy: second.agentCode }),
		]);
		expect(sentTo).toEqual([email, email]);
	});

	it("keeps one recruit when the same sign-up arrives twice at once", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "double.tap@example.com";
		const link = await joinTokenOf(ctx.db, agentCode);

		const answers = await Promise.all(
			[1, 2].map(async () =>
				(await recruitSignUp(auth, { link, email })).json(),
			),
		);

		expect(answers).toEqual(
			expect.arrayContaining([
				{ ok: true },
				{ ok: false, reason: "already_signed_up" },
			]),
		);
		expect(await usersWithEmail(ctx.db, email)).toHaveLength(1);
	});

	it("writes no mobile, image or seat on the recruit's sign-in, whatever the body carries", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "no.phone@example.com";

		await post(auth, "/recruit/sign-up", {
			name: "Lea Recto",
			email,
			link: await joinTokenOf(ctx.db, agentCode),
			via: "link",
			mobile: "0917 555 0101",
			image: "https://example.com/me.jpg",
			role: "um",
			agentCode: "79990001",
		});

		expect(await usersWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({
				role: "recruit",
				mobile: null,
				image: null,
				agentCode: null,
			}),
		]);
	});

	it("keeps the facebook profile typed, and none for a blank one", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const body = {
			name: "Lea Recto",
			link: await joinTokenOf(ctx.db, agentCode),
			via: "link",
		};

		await post(auth, "/recruit/sign-up", {
			...body,
			email: "typed.fb@example.com",
			facebook: " fb.com/lea.recto ",
		});
		await post(auth, "/recruit/sign-up", {
			...body,
			email: "blank.fb@example.com",
			facebook: "  ",
		});

		expect(await recruitsWithEmail(ctx.db, "typed.fb@example.com")).toEqual([
			expect.objectContaining({ facebook: "fb.com/lea.recto" }),
		]);
		expect(await recruitsWithEmail(ctx.db, "blank.fb@example.com")).toEqual([
			expect.objectContaining({ facebook: null }),
		]);
	});
});

describe("recruit sign-up requests", () => {
	it("refuses a fourth sign-up from the same address within a minute", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const link = await joinTokenOf(ctx.db, agentCode);

		for (let i = 0; i < 3; i++) {
			await recruitSignUp(auth, { link });
		}
		const fourth = await recruitSignUp(auth, { link });

		expect(fourth.status).toBe(429);
	});
});

describe("inviterByLink", () => {
	it("names the agent whose join token it is", async () => {
		const { ctx, outbox } = setup();
		const { agentCode, name } = await invite(ctx, outbox);
		const token = await joinTokenOf(ctx.db, agentCode);

		expect(await inviterByLink(ctx.db, token, TODAY)).toEqual({
			agentCode,
			name,
		});
	});

	it("is null for a token no agent holds, a closed seat's, and a departed agent's", async () => {
		const { ctx, outbox } = setup();
		const closed = await invite(ctx, outbox);
		await closeSeat(ctx, closed.seatId);
		const departed = await invite(ctx, outbox);
		await ctx.db
			.update(agent)
			.set({ terminationDate: "2026-09-23" })
			.where(eq(agent.agentCode, departed.agentCode));

		for (const token of [
			"demo-join-link-79999999",
			await joinTokenOf(ctx.db, closed.agentCode),
			await joinTokenOf(ctx.db, departed.agentCode),
		]) {
			expect(await inviterByLink(ctx.db, token, TODAY)).toBeNull();
		}
	});
});

/** a recruit signed up from a fresh seat's link and signed in by the code the sign-up emailed */
async function signedInRecruit(
	ctx: Parameters<typeof createInvite>[0],
	auth: Auth,
	outbox: EmailMessage[],
) {
	const { agentCode } = await invite(ctx, outbox);
	recruitCount += 1;
	const email = `signed.in.recruit${recruitCount}@example.com`;
	await recruitSignUp(auth, {
		link: await joinTokenOf(ctx.db, agentCode),
		email,
	});
	const otp = signInCodeIn(outbox.at(-1), email);
	const res = await post(auth, "/sign-in/email-otp", { email, otp });
	const [row] = await usersWithEmail(ctx.db, email);
	if (!row) throw new Error("the sign-up wrote no user row");
	return { userId: row.id, email, agentCode, cookie: cookieHeader(res) };
}

describe("a signed-in recruit", () => {
	it("is unverified until signing in by the emailed code, and verified after", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "proves.inbox@example.com";
		await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, agentCode),
			email,
		});
		const before = await usersWithEmail(ctx.db, email);

		const otp = signInCodeIn(outbox.at(-1), email);
		await post(auth, "/sign-in/email-otp", { email, otp });

		expect(before).toEqual([expect.objectContaining({ emailVerified: false })]);
		expect(await usersWithEmail(ctx.db, email)).toEqual([
			expect.objectContaining({ emailVerified: true }),
		]);
	});

	it("signs in with the code the sign-up emailed, and holds no seat", async () => {
		const { ctx, auth, outbox } = setup();

		const { userId, cookie } = await signedInRecruit(ctx, auth, outbox);

		expect(await sessionSeat(auth, cookie)).toBe(userId);
		expect(
			await getCurrentSeat(auth, ctx.db, new Headers({ cookie })),
		).toBeNull();
	});

	it("is who getCurrentRecruit answers, with the link that brought them", async () => {
		const { ctx, auth, outbox } = setup();
		const { userId, email, agentCode, cookie } = await signedInRecruit(
			ctx,
			auth,
			outbox,
		);

		const found = await getCurrentRecruit(
			auth,
			ctx.db,
			new Headers({ cookie }),
		);

		expect(found).toEqual({
			id: userId,
			name: expect.any(String),
			email,
			invitedBy: agentCode,
			via: "link",
			facebook: null,
			signedUpOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
		});
	});
});

describe("a recruit's own details", () => {
	it("takes no image from google, on sign-in or on linking", () => {
		const options: BetterAuthOptions = setup().auth.options;
		const google = options.socialProviders?.google;
		if (!google || typeof google === "function") {
			throw new Error("expected google configured as options");
		}

		expect(google.overrideUserInfoOnSignIn).toBeFalsy();
		expect(options.account?.accountLinking?.updateUserInfoOnLink).toBeFalsy();
	});

	it("refuses a mobile or an image, and the row keeps neither", async () => {
		const { ctx, auth, outbox } = setup();
		const { userId, cookie } = await signedInRecruit(ctx, auth, outbox);

		const mobile = await post(
			auth,
			"/update-user",
			{ mobile: "0917 555 0101" },
			cookie,
		);
		const image = await post(
			auth,
			"/update-user",
			{ image: "https://example.com/me.jpg" },
			cookie,
		);

		expect([mobile.status, image.status]).toEqual([403, 403]);
		expect(await seatRow(ctx.db, userId)).toMatchObject({
			mobile: null,
			image: null,
		});
	});

	it("still writes the name they correct", async () => {
		const { ctx, auth, outbox } = setup();
		const { userId, cookie } = await signedInRecruit(ctx, auth, outbox);

		await post(auth, "/update-user", { name: "Lea Recto" }, cookie);

		expect(await seatRow(ctx.db, userId)).toMatchObject({ name: "Lea Recto" });
	});
});

describe("getCurrentRecruit", () => {
	it("is null for a seat's session", async () => {
		const { ctx, auth, outbox } = setup();
		const { token } = await invite(ctx, outbox);
		const cookie = cookieHeader(await claim(auth, token));

		expect(
			await getCurrentRecruit(auth, ctx.db, new Headers({ cookie })),
		).toBeNull();
	});

	it("is null without a session", async () => {
		const { ctx, auth } = setup();

		expect(await getCurrentRecruit(auth, ctx.db, new Headers())).toBeNull();
	});
});

let codedCount = 0;
/** the agent list's appointment date for every coded recruit here */
const CODED_ON = "2026-09-20";

/** a signed-in recruit with an agent code typed, and the agent list's appointment date for it */
async function codedRecruit(
	ctx: Parameters<typeof createInvite>[0],
	auth: Auth,
	outbox: EmailMessage[],
	{ imported = true }: { imported?: boolean } = {},
) {
	const signedIn = await signedInRecruit(ctx, auth, outbox);
	codedCount += 1;
	const code = `7400${String(codedCount).padStart(4, "0")}`;
	const [record] = await ctx.db
		.select({ id: recruit.id })
		.from(recruit)
		.where(eq(recruit.userId, signedIn.userId));
	const recruitId = record?.id ?? "";
	const typed = await setRecruitAgentCode(ctx.db, {
		actor: "um",
		recruitId,
		agentCode: code,
	});
	if (!typed.ok) throw new Error(typed.reason);
	// the agent list import's row for the code
	if (imported) await ensureAgentRow(ctx.db, code, CODED_ON);
	return { ...signedIn, recruitId, code };
}

describe("converting a recruit to an agent", () => {
	it("turns a coded, signed-in recruit's own sign-in into an agent seat and ends their sessions", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const before = await seatRow(ctx.db, coded.userId);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(result).toEqual({ ok: true, seatId: coded.userId });
		expect(await seatRow(ctx.db, coded.userId)).toMatchObject({
			email: before?.email,
			name: before?.name,
			role: "agent",
			status: "active",
			agentCode: coded.code,
		});
		expect(await recruitsWithEmail(ctx.db, coded.email)).toEqual([
			{ invitedBy: coded.agentCode, via: "link", facebook: null },
		]);
		expect(await sessionSeat(auth, coded.cookie)).toBeNull();
	});

	it("signs them in next by emailed code as the agent seat, home in the agent area", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		const otp = await sendCode(auth, outbox, coded.email);
		const res = await post(auth, "/sign-in/email-otp", {
			email: coded.email,
			otp,
		});
		const headers = new Headers({ cookie: cookieHeader(res) });
		const seat = await getCurrentSeat(auth, ctx.db, headers);

		expect(seat).toMatchObject({
			id: coded.userId,
			email: coded.email,
			role: "agent",
			status: "active",
			agentCode: coded.code,
		});
		expect(seat && homePath({ seat })).toBe("/agent");
		expect(await getCurrentRecruit(auth, ctx.db, headers)).toBeNull();
	});

	it("lets them save a mobile once they sign in as the agent", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});
		const otp = await sendCode(auth, outbox, coded.email);
		const cookie = cookieHeader(
			await post(auth, "/sign-in/email-otp", { email: coded.email, otp }),
		);

		const res = await post(
			auth,
			"/update-user",
			{ mobile: "0917 555 0101" },
			cookie,
		);

		expect(res.status).toBe(200);
		expect(await seatRow(ctx.db, coded.userId)).toMatchObject({
			mobile: "0917 555 0101",
		});
	});

	it("refuses an agent seat, leaving the recruit signed in as a recruit", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const before = await seatRow(ctx.db, coded.userId);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "agent",
			recruitId: coded.recruitId,
		});

		expect(result).toEqual({ ok: false, reason: "agent_seat" });
		expect(await seatRow(ctx.db, coded.userId)).toEqual(before);
		expect(await sessionSeat(auth, coded.cookie)).toBe(coded.userId);
	});

	it("answers unknown_recruit for an id no recruit holds", async () => {
		const { ctx } = setup();

		expect(
			await convertRecruitToAgent(ctx.db, {
				actor: "um",
				recruitId: "no-such-recruit",
			}),
		).toEqual({ ok: false, reason: "unknown_recruit" });
	});

	it("refuses a recruit with no agent code typed", async () => {
		const { ctx, auth, outbox } = setup();
		const recruitIn = await signedInRecruit(ctx, auth, outbox);
		const [record] = await ctx.db
			.select({ id: recruit.id })
			.from(recruit)
			.where(eq(recruit.userId, recruitIn.userId));
		const before = await seatRow(ctx.db, recruitIn.userId);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: record?.id ?? "",
		});

		expect(result).toEqual({ ok: false, reason: "not_coded" });
		expect(await seatRow(ctx.db, recruitIn.userId)).toEqual(before);
		expect(await sessionSeat(auth, recruitIn.cookie)).toBe(recruitIn.userId);
	});

	it("refuses a recruit whose code the agent list import doesn't carry yet", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox, { imported: false });
		const before = await seatRow(ctx.db, coded.userId);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(result).toEqual({ ok: false, reason: "not_coded" });
		expect(await seatRow(ctx.db, coded.userId)).toEqual(before);
		expect(await sessionSeat(auth, coded.cookie)).toBe(coded.userId);
	});

	it("refuses a coded recruit who has never signed in, whose address is unproven", async () => {
		const { ctx, auth, outbox } = setup();
		const { agentCode } = await invite(ctx, outbox);
		const email = "never.signed.in@example.com";
		await recruitSignUp(auth, {
			link: await joinTokenOf(ctx.db, agentCode),
			email,
		});
		const [record] = await ctx.db
			.select({ id: recruit.id })
			.from(recruit)
			.innerJoin(user, eq(user.id, recruit.userId))
			.where(eq(user.email, email));
		const recruitId = record?.id ?? "";
		await setRecruitAgentCode(ctx.db, {
			actor: "um",
			recruitId,
			agentCode: "74009001",
		});
		await ensureAgentRow(ctx.db, "74009001", CODED_ON);
		const before = await usersWithEmail(ctx.db, email);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId,
		});

		expect(result).toEqual({ ok: false, reason: "not_signed_in" });
		expect(await usersWithEmail(ctx.db, email)).toEqual(before);
	});

	it("refuses a second conversion, leaving the agent's new session alone", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const ask = { actor: "um" as const, recruitId: coded.recruitId };
		await convertRecruitToAgent(ctx.db, ask);
		const otp = await sendCode(auth, outbox, coded.email);
		const cookie = cookieHeader(
			await post(auth, "/sign-in/email-otp", { email: coded.email, otp }),
		);

		const result = await convertRecruitToAgent(ctx.db, ask);

		expect(result).toEqual({ ok: false, reason: "already_a_seat" });
		expect(await sessionSeat(auth, cookie)).toBe(coded.userId);
	});

	it("refuses a code a seat already carries, writing nothing", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const seated = await createInvite(ctx, {
			name: "Someone Else",
			email: "someone.else@example.com",
			agentCode: coded.code,
			role: "agent",
		});
		if (!seated.ok) throw new Error(seated.reason);
		const before = await seatRow(ctx.db, coded.userId);

		const result = await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(result).toEqual({ ok: false, reason: "code_on_a_seat" });
		expect(await seatRow(ctx.db, coded.userId)).toEqual(before);
		expect(await sessionSeat(auth, coded.cookie)).toBe(coded.userId);
	});

	it("refuses a recruit whose code changed after it was read, writing nothing", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const before = await seatRow(ctx.db, coded.userId);
		let corrected = false;
		// the um corrects the typed code after this conversion's read and before its write
		const racing = new Proxy(ctx.db, {
			get(db, key) {
				if (key !== "batch" || corrected) return Reflect.get(db, key, db);
				return async (...args: Parameters<Db["batch"]>) => {
					corrected = true;
					const typed = await setRecruitAgentCode(db, {
						actor: "um",
						recruitId: coded.recruitId,
						agentCode: "74999999",
					});
					if (!typed.ok) throw new Error(typed.reason);
					return db.batch(...args);
				};
			},
		});

		const result = await convertRecruitToAgent(racing, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(corrected).toBe(true);
		expect(result).toEqual({ ok: false, reason: "code_changed" });
		expect(await seatRow(ctx.db, coded.userId)).toEqual(before);
		expect(await sessionSeat(auth, coded.cookie)).toBe(coded.userId);
	});

	it("stays one of the inviting agent's recruits", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		const [record] = await ctx.db
			.select({ signedUpOn: recruit.signedUpOn })
			.from(recruit)
			.where(eq(recruit.id, coded.recruitId));
		const signedUpOn = record?.signedUpOn ?? "";

		await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(
			await readMyRecruitsAs(
				ctx.db,
				{ agentCode: coded.agentCode },
				signedUpOn,
				origin,
			),
		).toMatchObject({
			recruits: [{ id: coded.recruitId, signedUpOn }],
		});
	});

	it("leaves the recruitment funnel counting them as before", async () => {
		const { ctx, auth, outbox } = setup();
		const coded = await codedRecruit(ctx, auth, outbox);
		// the coding group counts them in the month the agent list appointed them
		const month = monthOf(CODED_ON);
		const before = await readRecruitmentFunnel(ctx.db, month);

		await convertRecruitToAgent(ctx.db, {
			actor: "um",
			recruitId: coded.recruitId,
		});

		expect(await readRecruitmentFunnel(ctx.db, month)).toEqual(before);
	});
});
