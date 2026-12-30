import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	pickableMonths,
	readPersistencyMonth,
	savePersistencyMonth,
} from "./persistency.server";
import {
	persistencyMonthInput,
	persistencyQueryInput,
} from "./persistency-inputs";

/**
 * the card's month and the months it may be switched to (spec/metrics.md §Persistency). the manila
 * day is read here rather than sent, so a tab left open across a month end can't offer a month pru
 * has not stated yet. the list rides along on every read — it costs nothing, and the route holding
 * its own copy of what is pickable is a second thing to keep true.
 */
export const getPersistencyMonth = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(persistencyQueryInput.partial().optional())
	.handler(async ({ data }) => {
		// no-store: a rate saved a moment ago has to come back changed
		setResponseHeader("Cache-Control", "no-store");
		const months = pickableMonths(manilaDate());
		const month = data?.month ?? months[0];
		return {
			month: await readPersistencyMonth(getDb(), month),
			months,
		};
	});

/** the rates the admin typed off pru's statement, stamped with the seat that typed them */
export const savePersistency = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(persistencyMonthInput)
	.handler(({ data, context }) =>
		savePersistencyMonth(getDb(), data.month, data.entries, context.seat.id),
	);
