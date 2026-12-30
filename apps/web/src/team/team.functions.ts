import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readUnitTeam } from "./team.server";

/** the unit's tree and its segment counts, for the um's team screen */
export const getUnitTeam = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(async () => {
		setResponseHeader("Cache-Control", "no-store");
		return readUnitTeam(getDb(), manilaDate());
	});
