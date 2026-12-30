import * as z from "zod";

const RATE_RANGE = "Enter a rate from 0 to 100";

/**
 * one agent's persistency as pru states it (spec/metrics.md §Persistency is typed in, monthly, per
 * agent): a percent, fractions kept — the column is a real, and a statement reads 86.5 as readily
 * as 86. null is a month this agent has no entry for, which reads *not entered* — never 0%, and
 * never last month's figure.
 */
export const persistencyRateInput = z
	.number(RATE_RANGE)
	.min(0, RATE_RANGE)
	.max(100, RATE_RANGE)
	.nullable();

/**
 * the box as the admin leaves it. an emptied box is null, which is how a month's entry is taken
 * back; a word is NaN, which the rate refuses as the non-number it is. the pipe is what puts the
 * typed string back through validation — a transform's own output is otherwise unchecked.
 */
export const typedRateInput = z
	.string()
	.trim()
	.transform((typed) => (typed === "" ? null : Number(typed)))
	.pipe(persistencyRateInput);

/** the card as the form parses it: one box per line on screen, in the order they were handed down */
export const persistencyCardInput = z.object({
	rates: z.array(typedRateInput),
});

const MONTH_SHAPE = "Not a yyyy-mm month";

/** the manila month both the read and the write name it by */
export const manilaMonthInput = z
	.string()
	.regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, MONTH_SHAPE);

/** which month the card is asking for; omitted, the read opens on the newest pickable one */
export const persistencyQueryInput = z.object({ month: manilaMonthInput });

/**
 * the whole card as the write takes it: the manila month, and only the lines the admin changed —
 * an untouched line sent along would re-stamp `enteredBy` and `enteredAt` on a row nobody edited,
 * and the screen's *edits noted* would stop meaning anything.
 */
export const persistencyMonthInput = z.object({
	month: manilaMonthInput,
	entries: z.array(
		z.object({
			agentCode: z.string().min(1),
			rate: persistencyRateInput,
		}),
	),
});
