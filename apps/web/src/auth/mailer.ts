import { unit } from "@/unit";
import type { AuthEnv } from "./env";

export interface EmailMessage {
	to: string;
	subject: string;
	html: string;
	text: string;
}

export type Mailer = (message: EmailMessage) => Promise<void>;

export function mailerFromEnv(env: AuthEnv): Mailer {
	const host = env.SMTP_HOST;
	if (!host) {
		return async ({ to, subject, text }) => {
			console.log(
				`email not sent (SMTP_HOST unset)\nto: ${to}\nsubject: ${subject}\n\n${text}`,
			);
		};
	}
	const port = Number(env.SMTP_PORT ?? "587");
	if (port !== 587 && port !== 465) {
		throw new Error(`SMTP_PORT must be 587 or 465, got ${env.SMTP_PORT}`);
	}
	const from = env.SMTP_FROM;
	if (!from) throw new Error("SMTP_FROM is required when SMTP_HOST is set");
	return async ({ to, subject, html, text }) => {
		// imported lazily: worker-mailer needs cloudflare:sockets, absent under node
		const { WorkerMailer } = await import("worker-mailer");
		await WorkerMailer.send(
			{
				host,
				port,
				secure: port === 465,
				startTls: port === 587,
				credentials:
					env.SMTP_USER && env.SMTP_PASS
						? { username: env.SMTP_USER, password: env.SMTP_PASS }
						: undefined,
				authType: ["plain", "login"],
			},
			{
				from: { name: emailBrand(env).senderName, email: from },
				to,
				subject,
				html,
				text,
			},
		);
	};
}

export type SendResult = { ok: true } | { ok: false; error: unknown };

/**
 * sends through `mailer`, or the env's smtp mailer; never throws, so a refused
 * send can't fail the sign-in or invite that triggered it. `label` names the
 * email in the log: subjects can carry a sign-in code, addresses are personal.
 */
export async function sendEmail(
	{ env, mailer }: { env: AuthEnv; mailer?: Mailer },
	label: string,
	message: EmailMessage,
): Promise<SendResult> {
	try {
		// inside the try: mailerFromEnv throws on a misconfigured smtp env
		await (mailer ?? mailerFromEnv(env))(message);
		return { ok: true };
	} catch (error) {
		console.error(`email not sent: ${label}`, error);
		return { ok: false, error };
	}
}

/** the names an email is signed with */
export function emailBrand(env: AuthEnv) {
	return { unitName: unit.name, senderName: env.SMTP_FROM_NAME || unit.name };
}
