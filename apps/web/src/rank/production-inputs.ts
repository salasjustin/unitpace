import * as z from "zod";
import { performanceInput } from "@/carrier/performance-inputs";

/** the agent Production read's whole input: the period toggle's position, on the um's scale */
export const productionInput = performanceInput;

/** the um's Production narrowed to one agent: the same period, and the agent by code */
export const unitAgentProductionInput = productionInput.and(
	z.object({ agent: z.string().min(1).optional() }),
);
