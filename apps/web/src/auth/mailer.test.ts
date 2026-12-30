import { afterEach, describe, expect, it, vi } from "vitest";
import { unit } from "@/unit";
import type { AuthEnv } from "./env";
import { mailerFromEnv, sendEmail } from "./mailer";

const transport = vi.hoisted(() => ({ send: vi.fn(async () => {}) }));
// the real transport opens cloudflare:sockets, absent under node
vi.mock("worker-mailer", () => ({ WorkerMailer: transport }));

const env = {
	DB: {} as D1Database,
	BETTER_AUTH_SECRET: "x".repeat(32),
	BETTER_AUTH_URL: "http://localhost:5173",
} satisfies AuthEnv;

afterEach(() => {
	vi.restoreAllMocks();
});

describe("mailerFromEnv", () => {
	it("logs recipient, subject and body when SMTP_HOST is unset", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		await mailerFromEnv(env)({
			to: "ana@example.com",
			subject: "Your sign-in code",
			html: "<p>Code: 482913</p>",
			text: "Code: 482913",
		});
		expect(log).toHaveBeenCalledOnce();
		const printed = String(log.mock.calls[0]?.[0]);
		expect(printed).toContain("to: ana@example.com");
		expect(printed).toContain("subject: Your sign-in code");
		expect(printed).toContain("Code: 482913");
	});

	it("signs as the unit when SMTP_FROM_NAME is unset", async () => {
		await mailerFromEnv({
			...env,
			SMTP_HOST: "smtp.example.com",
			SMTP_FROM: "signin@example.com",
		})({ to: "ana@example.com", subject: "s", html: "<p>h</p>", text: "t" });
		expect(transport.send).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				from: { name: unit.name, email: "signin@example.com" },
			}),
		);
	});

	it("refuses port 25", () => {
		expect(() =>
			mailerFromEnv({
				...env,
				SMTP_HOST: "smtp.example.com",
				SMTP_PORT: "25",
				SMTP_FROM: "signin@example.com",
			}),
		).toThrow("SMTP_PORT must be 587 or 465");
	});
});

describe("sendEmail", () => {
	it("answers a failed send with an error instead of throwing", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const refused = new Error("550 mailbox unavailable");
		const result = await sendEmail(
			{
				env,
				mailer: async () => {
					throw refused;
				},
			},
			"sign-in",
			{ to: "ana@example.com", subject: "s", html: "<p>h</p>", text: "t" },
		);
		expect(result).toEqual({ ok: false, error: refused });
	});
});
