import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { removeActivityInput } from "@/activity/activity-inputs";
import { seatRequired } from "@/auth/seat-required";
import { readMyClientsTabAs } from "@/challenge/challenge-clients.server";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	correctClientMoveAs,
	moveClientAs,
	readMyClientPageAs,
	removeClientMoveAs,
	startClientAs,
	updateClientDetailsAs,
} from "./clients.server";
import {
	clientDetailsInput,
	clientRefInput,
	correctClientMoveInput,
	moveClientInput,
	myClientsInput,
	startClientInput,
} from "./clients-inputs";

/**
 * *Schedule an appointment*: the client an agent starts from a meeting they have booked. every
 * field but the alias is the agent's to skip, and the owner is the seat's own code — there is no
 * agent code to send, as on the counter writes. no day is read here: a scheduled meeting is a day
 * still to come, which is the point of scheduling one.
 */
export const startMyClient = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(startClientInput)
	.handler(({ data, context }) => startClientAs(getDb(), context.seat, data));

/**
 * the Clients tab's load: the signed-in seat's own clients, and the running challenges it can filter
 * them to, filtered to the one named. no agent code to send — that is the one input that would make
 * another agent's list reachable, and only the agent who logged a client ever sees them
 */
export const getMyClients = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.validator(myClientsInput)
	.handler(({ data, context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readMyClientsTabAs(
			getDb(),
			context.seat,
			data.challenge,
			manilaDate(),
		);
	});

/**
 * one client's own page: the client, their moves and the two pickers the sheets on it are filled
 * from. the id is the only input, and the read answers it for the agent who logged that client
 * alone — the um's read of an agent's clients is `readClients`, alias-free and no page at all.
 * `null` where there is no such client of theirs, which is the same answer either way
 */
export const getMyClient = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.validator(clientRefInput)
	.handler(async ({ data, context }) => {
		setResponseHeader("Cache-Control", "no-store");
		const page = await readMyClientPageAs(
			getDb(),
			context.seat,
			data.clientId,
			manilaDate(),
		);
		return page ?? null;
	});

/**
 * one step along a client's own path — presented, closed, submitted, and nothing past it. each
 * press is its own write on a step the client has not reached, so *Submit* records a submission and
 * never the two before it, and a second press of one already recorded is refused rather than
 * doubled. the day is the one the agent gives it, which the open month bounds.
 */
export const moveMyClient = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(moveClientInput)
	.handler(({ data, context }) =>
		moveClientAs(getDb(), context.seat, data, manilaDate()),
	);

/**
 * the details the *Presented* sheet fills in, on a client already started. the whole set the sheet
 * shows: a field the agent emptied there is cleared here, which is what makes a mistyped alias
 * something they can fix.
 */
export const saveMyClientDetails = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(clientDetailsInput)
	.handler(({ data, context }) =>
		updateClientDetailsAs(getDb(), context.seat, data),
	);

/**
 * fixes the day a move happened on, and who the agent was with. a later row standing in the earlier
 * one's place — the first is never erased — and only while the open month still holds both days.
 */
export const correctMyClientMove = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(correctClientMoveInput)
	.handler(({ data, context }) =>
		correctClientMoveAs(getDb(), context.seat, data, manilaDate()),
	);

/**
 * takes a step pressed by mistake back off the client, by the mechanism a correction uses: nothing
 * is deleted, and the step is theirs to press again.
 */
export const removeMyClientMove = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(removeActivityInput)
	.handler(({ data, context }) =>
		removeClientMoveAs(getDb(), context.seat, data, manilaDate()),
	);
