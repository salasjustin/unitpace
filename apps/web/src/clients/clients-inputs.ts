import * as z from "zod";
import { agentCodeInput, catalogueId } from "@/activity/activity-inputs";
import { CLIENT_STEPS } from "@/activity/funnels";
import type { ClientWarmth } from "@/db/schema";

// an object rather than a tuple: the satisfies fails if the column's set grows past this list
const warmths = {
	cold: "cold",
	warm: "warm",
} as const satisfies Record<ClientWarmth, ClientWarmth>;

/**
 * how long an alias may be. it is a nickname and how the agent knows them — *Doc from the gym* —
 * and the form says so out loud: never a client's real name, and nothing that reaches the person
 */
const MAX_ALIAS = 60;

// one wording for both aliases the sheet takes: a blank referrer is dropped before it is parsed
const alias = z
	.string()
	.trim()
	.min(1, "Enter a nickname.")
	.max(MAX_ALIAS, `Keep a nickname to ${MAX_ALIAS} characters.`);

/**
 * a job an agent typed under *Other*, as the sheets send it and as the um's sweep answers it. the
 * capitals are kept as typed: the sweep folds case the way the unique keys do, so one word typed
 * two ways is one row there
 */
export const typedOccupation = z
	.string()
	.trim()
	.min(1)
	.max(MAX_ALIAS, `Keep a job to ${MAX_ALIAS} characters.`);

/**
 * what the agent knows about a client, as both sheets that fill one in take it — the appointment
 * apart, which starts a client rather than describing one. there is no phone, email, address or
 * birthday to send: the table holds no such column, and `src/client-privacy.test.ts` holds it to
 * exactly what it does hold
 */
const details = {
	alias,
	/** from the unit's list, or typed under *Other* — never both */
	occupationId: catalogueId.optional(),
	occupationOther: typedOccupation.optional(),
	warmth: z.enum(warmths).optional(),
	referrerAlias: alias.optional(),
};

/** the pair is one field in two spellings, so one of them arrives or neither does */
const oneOccupation = (draft: {
	occupationId?: string;
	occupationOther?: string;
}) => draft.occupationId === undefined || draft.occupationOther === undefined;

const OCCUPATION_PAIR = {
	path: ["occupationOther"],
	message: "Pick an occupation or type one, not both.",
};

/**
 * a client, as the agent starts one. no agent code: the client is the seat's, so a sent one is
 * stripped, as on the counter writes
 */
export const startClientInput = z
	.object({
		...details,
		/** the appointment that starts them: a day still to come is the usual one */
		scheduledOn: z.iso.date().optional(),
	})
	.refine(oneOccupation, OCCUPATION_PAIR);

/**
 * the details the *Presented* sheet fills in, and the one edit a client's record has: the whole set
 * the sheet shows, so a field the agent emptied there arrives absent and is cleared. the booking is
 * no part of it — the appointment is what started the client, not a detail of them
 */
export const clientDetailsInput = z
	.object({ clientId: z.uuid(), ...details })
	.refine(oneOccupation, OCCUPATION_PAIR);

/** one move along a client's own path: presented, closed, submitted, and nothing past it */
export const moveClientInput = z.object({
	clientId: z.uuid(),
	step: z.enum(CLIENT_STEPS),
	/** the day it happened; the move is filled in after the meeting */
	date: z.iso.date(),
	/** the um's code when the um was at the presentation — the tag that credits them */
	helpedBy: agentCodeInput.optional(),
});

/**
 * the Clients tab's one input: a running challenge to filter the list to, by id. never an agent
 * code — the list is the seat's own
 */
export const myClientsInput = z.object({ challenge: z.uuid().optional() });

/** one client, by id: their own page's read */
export const clientRefInput = z.object({ clientId: z.uuid() });

/**
 * a correction to one move: the day it belongs on, and who the agent was with. the step and the
 * client are the row's own and are never sent — a correction fixes a move, it does not make one
 */
export const correctClientMoveInput = z.object({
	activityId: z.uuid(),
	date: z.iso.date(),
	/** left out to take the tag off, which takes the helper's credit with it */
	helpedBy: agentCodeInput.optional(),
});
