import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { recruitRequired } from "@/auth/recruit-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readMyJourney } from "./my-journey.server";

/** the signed-in recruit's own status page; a seat's session is turned away by the middleware */
export const getMyJourney = createServerFn({ method: "GET" })
	.middleware([recruitRequired])
	.handler(async ({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		const journey = await readMyJourney(
			getDb(),
			context.recruit.id,
			manilaDate(),
		);
		// recruitRequired found this sign-in's record, which nothing deletes
		if (journey === null) throw new Error("no recruit record for this sign-in");
		return journey;
	});
