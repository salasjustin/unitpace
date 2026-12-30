import * as z from "zod";
import { performanceInput } from "@/carrier/performance-inputs";
import { manilaMonthInput } from "@/carrier/persistency-inputs";

/** the Sales page's period, and the agent the um narrows it to by code, none for the whole unit */
export const salesPageInput = performanceInput.and(
	z.object({ agent: z.string().min(1).optional() }),
);

/**
 * the Recruitment page's month, none for the current manila month, and the agent the um narrows
 * it to by code, none for the whole unit
 */
export const recruitmentTabInput = z.object({
	recruitMonth: manilaMonthInput.optional(),
	agent: z.string().min(1).optional(),
});

/** Activities' unit events, narrowed by code to the agent the um names, none for the whole unit */
export const unitEventsPageInput = z.object({
	agent: z.string().min(1).optional(),
});
