import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db/client";
import { activity, agent, type SeatRole, user } from "@/db/schema";
import { ensureJoinLink } from "@/recruit/join-link.server";
import { startD1 } from "@/testing/d1";
import type { AuthEnv } from "./env";
import type { EmailMessage } from "./mailer";
import { signUpRecruit } from "./recruits.server";
import { closeAs, inviteAs, resendAs } from "./seat-actions.server";

let d1: Awaited<ReturnType<typeof startD1>>;

beforeAll(async () => {
	d1 = await startD1();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

function setup() {
	const env: AuthEnv = {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: "http://localhost:5173",
	};
	const outbox: EmailMessage[] = [];
	const ctx = {
		env,
		db: createDb(d1.d1),
		mailer: async (m: EmailMessage) => {
			outbox.push(m);
		},
	};
	return { ctx, outbox };
}

let count = 0;

function newPerson(role: SeatRole) {
	count += 1;
	return {
		name: `Person ${count}`,
		email: `person${count}@example.com`,
		agentCode:
			role === "admin" ? null : `7200${String(count).padStart(4, "0")}`,
		role,
	};
}

const actor = (role: SeatRole) => ({ role });

describe("inviteAs", () => {
	it("refuses an admin inviting another admin, sending nothing", async () => {
		const { ctx, outbox } = setup();
		const result = await inviteAs(ctx, actor("admin"), newPerson("admin"));
		expect(result).toEqual({ ok: false, reason: "forbidden" });
		expect(outbox).toHaveLength(0);
	});
});

async function seated(ctx: ReturnType<typeof setup>["ctx"], role: SeatRole) {
	const result = await inviteAs(ctx, actor("um"), newPerson(role));
	if (!result.ok) throw new Error(result.reason);
	return result.seatId;
}

describe("resendAs", () => {
	it("refuses an admin resending an admin's invite, sending nothing", async () => {
		const { ctx, outbox } = setup();
		const seatId = await seated(ctx, "admin");
		outbox.length = 0;
		const result = await resendAs(ctx, actor("admin"), seatId);
		expect(result).toEqual({ ok: false, reason: "forbidden" });
		expect(outbox).toHaveLength(0);
	});

	it("lets the admin resend an agent's invite", async () => {
		const { ctx, outbox } = setup();
		const seatId = await seated(ctx, "agent");
		outbox.length = 0;
		expect(await resendAs(ctx, actor("admin"), seatId)).toEqual({ ok: true });
		expect(outbox).toHaveLength(1);
	});

	it("reports an unknown seat as not invited", async () => {
		const { ctx } = setup();
		expect(await resendAs(ctx, actor("um"), "no-such-seat")).toEqual({
			ok: false,
			reason: "not_invited",
		});
	});
});

describe("closeAs", () => {
	it("refuses an admin closing an admin seat, leaving it open", async () => {
		const { ctx } = setup();
		const seatId = await seated(ctx, "admin");
		const result = await closeAs(ctx, actor("admin"), seatId);
		expect(result).toEqual({ ok: false, reason: "forbidden" });
		expect(await resendAs(ctx, actor("um"), seatId)).toEqual({ ok: true });
	});

	it("lets the um close an admin seat", async () => {
		const { ctx } = setup();
		const seatId = await seated(ctx, "admin");
		expect(await closeAs(ctx, actor("um"), seatId, "2026-09-17")).toEqual({
			ok: true,
		});
		expect(await resendAs(ctx, actor("um"), seatId)).toEqual({
			ok: false,
			reason: "not_invited",
		});
	});

	it("reports an unknown seat as not found", async () => {
		const { ctx } = setup();
		expect(await closeAs(ctx, actor("um"), "no-such-seat")).toEqual({
			ok: false,
			reason: "not_found",
		});
	});

	it("reports a recruit's sign-in as not found, leaving it open", async () => {
		const { ctx } = setup();
		const inviter = newPerson("agent");
		await inviteAs(ctx, actor("um"), inviter);
		const email = `recruit${count}@example.com`;
		await signUpRecruit(
			{ db: ctx.db, today: "2026-09-24", sendSignIn: async () => {} },
			{
				name: "Lea Recto",
				email,
				facebook: null,
				link: await ensureJoinLink(
					ctx.db,
					inviter.agentCode ?? "",
					"2026-09-24",
				),
				via: "link",
			},
		);
		const [signIn] = await ctx.db
			.select({ id: user.id })
			.from(user)
			.where(eq(user.email, email));

		expect(await closeAs(ctx, actor("um"), signIn?.id ?? "")).toEqual({
			ok: false,
			reason: "not_found",
		});
		expect(
			await ctx.db
				.select({ status: user.status })
				.from(user)
				.where(eq(user.email, email)),
		).toEqual([{ status: "active" }]);
	});
});

describe("the agent row an invite needs", () => {
	it("creates one for a seat's agent code, so its first activity has a row to reference", async () => {
		const { ctx } = setup();
		const invited = newPerson("agent");
		const result = await inviteAs(ctx, actor("um"), invited);
		if (!result.ok) throw new Error(result.reason);
		const agentCode = invited.agentCode ?? "";
		await expect(
			ctx.db.insert(activity).values({
				id: crypto.randomUUID(),
				agentCode,
				activityDate: "2026-09-18",
				funnelStep: "approached",
				recordedBy: "agent",
			}),
		).resolves.toBeDefined();
	});

	it("creates none for an admin who carries no agent code", async () => {
		const { ctx } = setup();
		const before = await ctx.db.select().from(agent);
		expect(await inviteAs(ctx, actor("um"), newPerson("admin"))).toMatchObject({
			ok: true,
		});
		expect(await ctx.db.select().from(agent)).toHaveLength(before.length);
	});
});
