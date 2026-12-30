import * as z from "zod";

/** manila yyyy-mm-dd, a day the calendar has */
const day = z.iso.date();

/**
 * the performance read's whole input: the period toggle's position, and on custom the days picked,
 * both ends inside. yyyy-mm-dd orders as it sorts in time
 */
export const performanceInput = z.discriminatedUnion("scope", [
	z.object({ scope: z.enum(["month", "year"]) }),
	z
		.object({ scope: z.literal("custom"), from: day, to: day })
		.refine(({ from, to }) => from <= to, {
			path: ["to"],
			message: "The range ends before it starts",
		}),
]);
