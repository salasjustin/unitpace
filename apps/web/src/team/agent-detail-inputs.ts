import * as z from "zod";

/** whichever agent a um-only call names; the code is the team table's key, not the caller's seat */
export const agentRef = z.object({ agentCode: z.string().trim().min(1) });

/** *Mark inactive* and *Mark active* */
export const inactiveChangeInput = agentRef.extend({ inactive: z.boolean() });

/** the *Reports to* control: an empty choice is the top of the unit, not a missing answer */
export const reportsToChangeInput = agentRef.extend({
	reportsTo: z
		.string()
		.trim()
		.nullable()
		.transform((code) => code || null),
});
