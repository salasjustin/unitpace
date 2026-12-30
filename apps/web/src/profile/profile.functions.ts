import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { seatRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readAgentProfile } from "./agent-profile.server";

/**
 * everything the agent's own Profile screen draws (spec/product.md §3, Profile). the day is read
 * here rather than sent, so a tab left open overnight can't pin the tenure to yesterday
 */
export const getAgentProfile = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(async ({ context }) => {
		// no-store: a name or mobile saved since the last read has to come back changed
		setResponseHeader("Cache-Control", "no-store");
		return {
			profile: await readAgentProfile(getDb(), context.seat.id),
			today: manilaDate(),
		};
	});
