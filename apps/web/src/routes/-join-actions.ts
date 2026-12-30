import { authClient } from "@/auth/client";
import type { RecruitSignUpResult } from "@/auth/recruits.server";
import {
	type JoinLink,
	type RecruitFormFields,
	signUpFromLink,
} from "@/recruit/join-link";

/** what the sign-up form hears back: the endpoint's own answer, or that it could not be reached */
export type SignUpOutcome =
	| RecruitSignUpResult
	| { ok: false; reason: "unavailable" };

/**
 * the landing's one write. the form hands over only what the visitor typed; the link the page was
 * opened on decides who invited them. a refused request — the per-isolate rate limit's 429 among
 * them — answers `unavailable` rather than throwing
 */
export async function signUpFromLanding(
	link: JoinLink,
	fields: RecruitFormFields,
): Promise<SignUpOutcome> {
	const { data } = await authClient.recruit.signUp(
		signUpFromLink(link, fields),
	);
	return data ?? { ok: false, reason: "unavailable" };
}
