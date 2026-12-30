import * as z from "zod";
import type { recruitSignUpInput } from "@/auth/recruit-inputs";

/**
 * an agent's join link: the landing at /join/$token, the token standing in for the agent code so
 * the address names no one. the qr carries the same address with `?via=qr`, so a sign-up says which
 * one it came by; the plain link carries no param
 */
export function joinLinks(origin: string, token: string) {
	const joinUrl = new URL(`/join/${encodeURIComponent(token)}`, origin);
	const qrUrl = new URL(joinUrl);
	qrUrl.searchParams.set("via", "qr");
	return { joinUrl: joinUrl.href, qrUrl: qrUrl.href };
}

/** the landing's search: anything but the qr's own mark reads as the plain link */
export const joinSearch = z.object({
	via: z.enum(["link", "qr"]).catch("link"),
});

/** where a sign-up came from: decided by the address it was made on, never typed */
export interface JoinLink {
	/** the join link's token, never the agent code */
	token: string;
	via: z.output<typeof joinSearch>["via"];
}

/** what the sign-up form collects; who invited them is not a field on it */
export type RecruitFormFields = Pick<
	z.input<typeof recruitSignUpInput>,
	"name" | "email" | "facebook"
>;

/** the sign-up body: the visitor's three fields, attributed by the link alone */
export function signUpFromLink(link: JoinLink, fields: RecruitFormFields) {
	return {
		name: fields.name,
		email: fields.email,
		facebook: fields.facebook,
		link: link.token,
		via: link.via,
	};
}
