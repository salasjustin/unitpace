import * as z from "zod";
import { typedOccupation } from "@/clients/clients-inputs";
import { catalogueId } from "./activity-inputs";

/**
 * the three answers the sweep takes, each naming the typed word rather than a row id: the value is
 * the key, and no table holds a row per typed word until *Leave* writes one
 */
export const addTypedOccupationInput = z.object({ value: typedOccupation });

/** *Fold in*: the word, and the listed occupation the clients who typed it move onto */
export const foldTypedOccupationInput = z.object({
	value: typedOccupation,
	intoId: catalogueId,
});

export const leaveTypedOccupationInput = z.object({ value: typedOccupation });
