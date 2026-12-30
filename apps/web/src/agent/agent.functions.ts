import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { myChallengeInput } from "@/agent/agent-inputs";
import {
	readActivityScreenAs,
	readHomeAs,
	readMyChallengeAs,
} from "@/agent/agent-reads.server";
import { seatRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";

/** Home's whole load for the signed-in agent, today in manila; a null day for a seat with no agent code */
export const getHome = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(async ({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readHomeAs(getDb(), context.seat, manilaDate());
	});

/** Activity's first load for the signed-in agent: its running challenges and the log's first page */
export const getMyActivity = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(async ({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readActivityScreenAs(getDb(), context.seat, manilaDate());
	});

/** one running challenge's page for a member of it; null for anything else, the route's not found */
export const getMyChallenge = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.validator(myChallengeInput)
	.handler(async ({ data, context }) => {
		// standings move with every tap in the unit
		setResponseHeader("Cache-Control", "no-store");
		return readMyChallengeAs(
			getDb(),
			context.seat,
			data.challengeId,
			manilaDate(),
		);
	});
