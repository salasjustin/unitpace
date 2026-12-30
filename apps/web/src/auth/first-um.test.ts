import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db/client";
import { user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import type { AuthEnv } from "./env";
import { handleFirstUmRequest } from "./first-um.server";
import type { EmailMessage } from "./mailer";
import { readClaimToken } from "./seats.server";

let d1: Awaited<ReturnType<typeof startD1>>;

beforeAll(async () => {
	d1 = await startD1();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

beforeEach(async () => {
	await createDb(d1.d1).delete(user);
});

const origin = "http://localhost:5173";

function setup(setupToken?: string) {
	const env: AuthEnv = {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: origin,
		SETUP_TOKEN: setupToken,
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

function post(body: unknown, token?: string) {
	return new Request(`${origin}/api/setup/first-um`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(token && { authorization: `Bearer ${token}` }),
		},
		body: JSON.stringify(body),
	});
}

const alex = {
	name: "Alex Sandoval",
	email: "alex@example.com",
	agentCode: "70000001",
};

describe("handleFirstUmRequest", () => {
	it("is not found while the deployment has no setup token", async () => {
		const { ctx, outbox } = setup();
		const res = await handleFirstUmRequest(post(alex, "anything"), ctx);
		expect(res.status).toBe(404);
		expect(outbox).toHaveLength(0);
	});

	it("refuses a wrong token, sending nothing", async () => {
		const { ctx, outbox } = setup("right-token");
		const res = await handleFirstUmRequest(post(alex, "wrong-token"), ctx);
		expect(res.status).toBe(401);
		expect(outbox).toHaveLength(0);
	});

	it("invites the um and answers with the claim link it emailed", async () => {
		const { ctx, outbox } = setup("right-token");
		const res = await handleFirstUmRequest(post(alex, "right-token"), ctx);
		expect(res.status).toBe(201);
		const { claimLink } = await res.json<{ claimLink: string }>();
		expect(outbox.map((m) => m.to)).toEqual(["alex@example.com"]);
		expect(outbox[0]?.text).toContain(claimLink);
		const token = new URL(claimLink).searchParams.get("token") ?? "";
		expect(await readClaimToken(ctx, token)).toMatchObject({
			name: "Alex Sandoval",
			agentCode: "70000001",
		});
	});

	it("refuses once the deployment has a um, sending nothing", async () => {
		const { ctx, outbox } = setup("right-token");
		await handleFirstUmRequest(post(alex, "right-token"), ctx);
		outbox.length = 0;
		const other = {
			name: "Other",
			email: "other@example.com",
			agentCode: "70000002",
		};
		const res = await handleFirstUmRequest(post(other, "right-token"), ctx);
		expect(res.status).toBe(409);
		expect(await res.json()).toEqual({ error: "um_exists" });
		expect(outbox).toHaveLength(0);
	});

	it("answers a missing field with 400, sending nothing", async () => {
		const { ctx, outbox } = setup("right-token");
		const res = await handleFirstUmRequest(
			post({ ...alex, agentCode: "" }, "right-token"),
			ctx,
		);
		expect(res.status).toBe(400);
		expect(outbox).toHaveLength(0);
	});

	it("still answers with the claim link when the email fails", async () => {
		const { ctx } = setup("right-token");
		const failing = {
			...ctx,
			mailer: async () => {
				throw new Error("smtp refused");
			},
		};
		const res = await handleFirstUmRequest(post(alex, "right-token"), failing);
		expect(res.status).toBe(201);
		const body = await res.json<{ claimLink: string; emailed: boolean }>();
		expect(body.emailed).toBe(false);
		expect(body.claimLink).toMatch(/^http:\/\/localhost:5173\/claim\?token=/);
	});
});
