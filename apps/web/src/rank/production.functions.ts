import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { seatRequired, umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readProductionAs, readUnitAgentProduction } from "./production.server";
import { productionInput, unitAgentProductionInput } from "./production-inputs";

/**
 * the Production screen in one call over the month or year to date or a custom span: the signed-in
 * agent's carrier period, promotion gates and own rank, and the unit's board with their row marked.
 * the agent's reads are null for a seat carrying no agent code; the code is the seat's, never a
 * caller's argument
 */
export const getProduction = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.validator(productionInput)
	.handler(async ({ context, data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readProductionAs(getDb(), context.seat, data, manilaDate());
	});

/**
 * the um's Production narrowed to one agent: the filter's choices, and that agent's screen as they
 * read it themselves. um-only, since here the agent code is the caller's argument
 */
export const getUnitAgentProduction = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(unitAgentProductionInput)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readUnitAgentProduction(getDb(), data, manilaDate());
	});
