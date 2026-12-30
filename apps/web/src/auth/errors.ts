const notLinked =
	"That account isn't linked to a seat. Use the invite link from your email, or sign in the way you did before.";

const sentences: Record<string, string> = {
	SEAT_CLOSED: "Your seat is closed, so sign-in has ended.",
	SEAT_NOT_CLAIMED:
		"Open the invite link in your email first to claim your seat.",
	CLAIM_LINK_INVALID:
		"This invite link has expired or was already used. Ask your unit manager to resend it.",
	signup_disabled: notLinked,
	account_not_linked: notLinked,
	account_already_linked_to_different_user:
		"That account is already attached to another seat. Pick a different one.",
	INVALID_OTP: "That code is wrong. Check the email and try again.",
	OTP_EXPIRED: "That code has expired. Send a new code.",
	TOO_MANY_ATTEMPTS: "Too many wrong entries for that code. Send a new code.",
};

const fallback = "Sign-in didn't work. Try again.";

/** a plain sentence for an error `code` from the auth client, or the `?error=` param on SIGN_IN_PATH after an oauth redirect */
export function signInErrorSentence(code: string | null | undefined): string {
	return (code && sentences[code]) || fallback;
}
