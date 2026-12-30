import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { seatRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { adjustApproachesAs } from "./activity.server";
import { readHistoryScreenAs } from "./activity-history.server";
import {
	activityHistoryInput,
	approachAdjustInput,
	correctActivityInput,
	logActivityInput,
	removeActivityInput,
} from "./activity-inputs";
import {
	correctOwnActivityAs,
	recordOwnActivityAs,
	removeOwnActivityAs,
} from "./log-activity.server";

/**
 * Home's approaches counter: a burst of taps, written as one approach apiece carrying the tag of
 * the button pressed. `date` is the day the caller believes it is counting against — a screen left
 * open past midnight lands its taps on the day it was tapping, which is the agent's to log while
 * the month is open.
 */
export const adjustMyApproaches = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(approachAdjustInput)
	.handler(({ data, context }) =>
		adjustApproachesAs(getDb(), context.seat, data, manilaDate()),
	);

/**
 * *Log activity*: one of the agent's own activities on one of their own days, with a variant per
 * axis it asks about. what may be logged is checked against the picker's own list on the server —
 * the sheet is not what keeps the unit's activities and the funnel steps out, and the helper a
 * practice meeting tags is held to the unit's own seats the same way.
 */
export const logMyActivity = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(logActivityInput)
	.handler(({ data, context }) =>
		recordOwnActivityAs(getDb(), context.seat, data, manilaDate()),
	);

/**
 * a page of Activity's event log: the signed-in agent's events, newest day first and activities
 * only — today's among them, and the days another agent tagged them as the helper on, since that
 * credit is read from the tag rather than logged by anyone. a null page for a seat carrying no
 * agent code. the first page is `getMyActivity`'s, beside the challenges.
 *
 * more than the page alone: a page asked for is a page drawn with the same
 * corrections offered on it, so the list a correction is held to rides along with each one
 */
export const getMyHistory = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.validator(activityHistoryInput)
	.handler(async ({ data, context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readHistoryScreenAs(getDb(), context.seat, data, manilaDate());
	});

/**
 * the agent's correction of one of their own events: the whole of what that event now says, always
 * against the seat's own agent code. what may be named is checked here and not withheld by the
 * screen — the unit's own activities among it, so a Follow-up cannot be corrected into attendance
 * nobody ticked them for.
 */
export const correctMyActivity = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(correctActivityInput)
	.handler(({ data, context }) =>
		correctOwnActivityAs(getDb(), context.seat, data, manilaDate()),
	);

/**
 * the agent taking one of their own events off the day it sits on. a row the unit recorded is
 * refused, as it is on the correction: it lands on their day from the um's tick list and they can
 * neither add nor remove one.
 */
export const removeMyActivity = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(removeActivityInput)
	.handler(({ data, context }) =>
		removeOwnActivityAs(getDb(), context.seat, data, manilaDate()),
	);
