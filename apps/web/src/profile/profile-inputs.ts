import * as z from "zod";

const NAME_REQUIRED = "Required";

/**
 * the *Your details* form, parsed: the only two fields a seat writes about itself. role, status and
 * agent code are server-written and are deliberately absent — a save carrying one is refused whole.
 *
 * the mobile is free-form: a philippine number is typed a dozen ways and nothing reads it back. an
 * emptied box stores null, which is how a seat takes their number off again
 */
export const agentDetailsInput = z.object({
	displayName: z.string().trim().min(1, NAME_REQUIRED),
	mobile: z
		.string()
		.trim()
		.transform((value) => value || null),
});
