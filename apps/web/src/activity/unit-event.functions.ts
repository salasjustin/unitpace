import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	unitEventInput,
	unitEventRemoveInput,
	unitEventRowsRemoveInput,
} from "./activity-inputs";
import {
	recordUnitEvent,
	removeUnitEvent,
	removeUnitEventRows,
} from "./unit-event.server";

/**
 * *Log a unit activity*: one event, its variants, and who was in the room. the seat is the
 * middleware's to say and never the caller's, and the seat rule behind it refuses an agent again —
 * the endpoint is reachable without the screen that draws the tick list.
 */
export const logUnitEvent = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(unitEventInput)
	.handler(({ data, context }) =>
		recordUnitEvent(
			getDb(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

/** unticking one attendee: the row on their day, which the agent whose day it is cannot reach. */
export const untickUnitEventAttendee = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(unitEventRemoveInput)
	.handler(({ data, context }) =>
		removeUnitEvent(
			getDb(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

/**
 * removing the whole event: the rows its group listed, taken off in one batch or not at all. the
 * event carries no id of its own, so the screen names the rows it can see.
 */
export const removeUnitEventGroup = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(unitEventRowsRemoveInput)
	.handler(({ data, context }) =>
		removeUnitEventRows(
			getDb(),
			{ actor: context.seat.role, rows: data.rows },
			manilaDate(),
		),
	);
