import * as z from "zod";

// the router json-parses any search value starting with a digit, so an all-digit code arrives as a number
export const emailSignInSearch = z.object({
	email: z.coerce.string().optional(),
	code: z.coerce.string().optional(),
});

/** the refusal code an oauth bounce or a hand-edited address names, drawn as a sentence on the form */
export const signInSearch = z.object({
	error: z.coerce.string().optional(),
});
