import * as z from "zod";
import { agentCodeInput, catalogueId } from "@/activity/activity-inputs";
import { EXAM_ROUTES } from "@/activity/exam-routes";

/** a recruit record's id: the uuid sign-up made, or a seed's own; the lookup decides the rest */
export const recruitId = z.string().min(1).max(80);

export const recruitRef = z.object({ recruitId });

const onItem = { recruitId, itemId: catalogueId };

const RECEIPT = "Enter the receipt number, 40 characters at most";

export const tickRecruitItemInput = z.object({
	...onItem,
	/** manila yyyy-mm-dd; a plain tick takes today when none is sent */
	doneOn: z.iso.date("Pick a date").optional(),
	/** a blank one is none, so the write, which knows the item's kind, is what asks for one */
	receiptNumber: z
		.string(RECEIPT)
		.trim()
		.max(40, RECEIPT)
		.transform((typed) => typed || undefined)
		.optional(),
});

export const untickRecruitItemInput = z.object(onItem);

/** an agent's table top on their own recruit: the day it was held, manila, not after today */
export const logTableTopInput = z.object({
	recruitId,
	doneOn: z.iso.date("Pick a date"),
});

export const setRecruitExamRouteInput = z.object({
	recruitId,
	route: z
		.enum(
			EXAM_ROUTES.map((route) => route.id),
			"Pick one of the four routes",
		)
		.nullable(),
});

export const setRecruitAgentCodeInput = z.object({
	recruitId,
	agentCode: agentCodeInput.nullable(),
});
