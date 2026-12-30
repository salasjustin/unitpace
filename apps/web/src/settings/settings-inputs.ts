import * as z from "zod";

const AMOUNT_REQUIRED = "Required";
const ABOVE_ZERO = "Enter an amount above ₱0";

// an empty box and a word both reach the schema as NaN, which is neither a number nor above zero
const pesoAmount = z.number(AMOUNT_REQUIRED).positive(ABOVE_ZERO);

/** the *Edit targets* dialog, parsed: the two monthly amounts, effective from the viewed month */
export const salesTargetsInput = z.object({
	teamMonthly: pesoAmount,
	perAgentMonthly: pesoAmount,
});
