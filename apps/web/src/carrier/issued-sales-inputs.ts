import * as z from "zod";

/** a page of the unit's recent issued sales: none for the first, else where the last one ended */
export const recentSalesInput = z.object({
	after: z
		.object({
			// manila yyyy-mm-dd
			date: z.iso.date(),
			row: z.int(),
		})
		.optional(),
});
