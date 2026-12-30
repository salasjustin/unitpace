import * as z from "zod";
import type { performanceInput } from "@/carrier/performance-inputs";
import { recruitmentTabInput } from "@/home/activities-inputs";

// the router json-parses any search value starting with a digit, so an all-digit carrier code
// arrives as a number

/** Update's *Open Team* hands over the file code it found no seat for, for Team to seat */
export const teamSearch = z.object({
	seat: z.coerce.string().optional(),
	// the sorted column and its direction, so a reload keeps the order. a word the table doesn't
	// sort on, or a direction with no column, reads as the default order
	sort: z.enum(["joined", "manpower"]).optional().catch(undefined),
	dir: z.enum(["asc", "desc"]).optional().catch(undefined),
});

/** Update's *Add as plan* hands over a NAP product: the contract type code and the carrier's name */
export const plansSearch = z.object({
	plan: z.coerce.string().optional(),
	planName: z.coerce.string().optional(),
});

// a day the url names, or none where it names something that isn't one
const searchDay = z.coerce
	.string()
	.pipe(z.iso.date())
	.optional()
	.catch(undefined);

const periodShape = {
	scope: z.enum(["month", "year", "custom"]).default("month").catch("month"),
	from: searchDay,
	to: searchDay,
};

/** the one agent a um's screen is narrowed to, by code; an empty value names none */
const agentSearch = z.coerce.string().min(1).optional().catch(undefined);

type PeriodSearch = z.output<z.ZodObject<typeof periodShape>>;

function periodOfSearch({
	scope,
	from,
	to,
}: PeriodSearch): z.output<typeof performanceInput> {
	if (scope !== "custom") return { scope };
	if (from === undefined || to === undefined) return { scope: "month" };
	return from <= to ? { scope, from, to } : { scope, from: to, to: from };
}

/**
 * Production's period, off the url so the period is linkable and the back button walks it: the
 * agent's own screen, and through `unitProductionSearch` the um's Production and Sales. whatever the read would turn down — a word it doesn't know,
 * a digit the router already parsed to a number, custom short a day — opens on the month to date;
 * a span named back to front is read the right way round
 */
export const productionSearch = z.object(periodShape).transform(periodOfSearch);

/**
 * the um's Production and Sales: the same period, and the one agent the screen is narrowed to by
 * code. its own schema so the agent can't ride along onto the agent's screen, which shares the period
 */
export const unitProductionSearch = z
	.object({
		...periodShape,
		agent: agentSearch,
	})
	.transform(({ agent, ...period }) => ({
		...periodOfSearch(period),
		...(agent === undefined ? {} : { agent }),
	}));

/**
 * Recruitment's funnel month, the current one wherever the url names no month, and the agent whose
 * recruits the screen is narrowed to
 */
export const recruitmentSearch = z.object({
	recruitMonth: recruitmentTabInput.shape.recruitMonth.catch(undefined),
	agent: agentSearch,
});

/** Activities' unit events, narrowed to the agent who was in the room; the catalogue never is */
export const unitEventsSearch = z.object({ agent: agentSearch });
