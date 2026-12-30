import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { agentRef } from "@/team/agent-detail-inputs";
import { readPromotionFor } from "./promotion.server";

/**
 * the four promotion gates over the trailing twelve months for whichever agent the um's detail
 * screen names — the one promotion read that crosses seats. null for a code no seat on the unit's
 * table carries
 */
export const getAgentPromotion = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(agentRef)
	.handler(({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readPromotionFor(getDb(), data.agentCode, manilaDate());
	});
