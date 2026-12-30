import * as z from "zod";

const manilaDate = z.iso.date();

/** the invite form, parsed; the um seat comes from the setup command, never from here */
export const inviteInput = z
	.object({
		name: z.string().trim().min(1, "Enter the name."),
		email: z.string().trim().pipe(z.email("Enter an email address.")),
		agentCode: z
			.string()
			.trim()
			.nullable()
			.transform((code) => code || null),
		role: z.enum(["agent", "admin"]),
		appointmentDate: manilaDate.optional(),
	})
	.superRefine((seat, ctx) => {
		// spec/domain.md §2: optional for an admin, who carries one only if they also sell
		if (seat.role === "agent" && !seat.agentCode) {
			ctx.addIssue({
				code: "custom",
				path: ["agentCode"],
				message: "Enter the agent code.",
			});
		}
	});

export const seatRefInput = z.object({ seatId: z.string().min(1) });

export const closeSeatInput = seatRefInput.extend({
	terminationDate: manilaDate.optional(),
});

export const claimTokenInput = z.object({ token: z.string().min(1) });
