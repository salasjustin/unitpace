import * as z from "zod";

/**
 * the recruit sign-up form, plus the two things its link carries. a public write, so every field
 * is bounded: unbounded, a stranger would choose the size of each row it writes
 */
export const recruitSignUpInput = z.object({
	name: z.string().trim().min(1, "Enter your name.").max(120),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.pipe(z.email("Enter an email address.").max(254)),
	facebook: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((profile) => profile || null),
	/**
	 * the join link's token, never an agent code; the recruit never types it. a minted one is 22
	 * base64url characters, the demo seed's a few more
	 */
	link: z
		.string()
		.min(22)
		.max(64)
		.regex(/^[A-Za-z0-9_-]+$/),
	via: z.enum(["link", "qr"]),
});

export type RecruitSignUpInput = z.output<typeof recruitSignUpInput>;
