import { eq } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/db/schema";
import type { AuthDeps } from "./auth.server";
import { type Mailer, mailerFromEnv } from "./mailer";
import { CLAIM_PATH } from "./paths";
import { createInvite } from "./seats.server";

const firstUmInput = z.object({
	name: z.string().trim().min(1),
	email: z.string().trim().pipe(z.email()),
	agentCode: z.string().trim().min(1),
});

/** POST /api/setup/first-um: the pm's one-time creation of the deployment's um seat */
export async function handleFirstUmRequest(
	request: Request,
	ctx: AuthDeps,
): Promise<Response> {
	const expected = ctx.env.SETUP_TOKEN;
	if (!expected) return new Response(null, { status: 404 });
	const given = request.headers.get("authorization")?.replace(/^Bearer /, "");
	if (!given || !(await sameSecret(given, expected))) {
		return new Response(null, { status: 401 });
	}

	const input = firstUmInput.safeParse(await request.json().catch(() => null));
	if (!input.success) {
		return Response.json(
			{ error: "invalid_input", message: z.prettifyError(input.error) },
			{ status: 400 },
		);
	}

	const [um] = await ctx.db
		.select({ id: user.id })
		.from(user)
		.where(eq(user.role, "um"))
		.limit(1);
	if (um) return Response.json({ error: "um_exists" }, { status: 409 });

	let claimLink = "";
	const capturing: Mailer = (message) => {
		claimLink = message.text.match(claimLinkPattern)?.[0] ?? "";
		return (ctx.mailer ?? mailerFromEnv(ctx.env))(message);
	};
	const result = await createInvite(
		{ ...ctx, mailer: capturing },
		{ ...input.data, role: "um" },
	);
	if (!result.ok && result.reason !== "email_failed") {
		return Response.json({ error: result.reason }, { status: 409 });
	}
	// the link is answered even when sending fails: the um seat exists by then and this endpoint won't run again
	return Response.json({ claimLink, emailed: result.ok }, { status: 201 });
}

const claimLinkPattern = new RegExp(`\\S+${CLAIM_PATH}\\?token=[\\w-]+`);

// digests first: equal lengths, and the loop never exits early on a mismatch
async function sameSecret(a: string, b: string) {
	const digest = async (s: string) =>
		new Uint8Array(
			await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
		);
	const [x, y] = await Promise.all([digest(a), digest(b)]);
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}
