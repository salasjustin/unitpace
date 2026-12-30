import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readAgentAreaAs } from "@/agent/agent-reads.server";
import { seatRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readMyTeam } from "./my-team.server";

/**
 * a leader's own subtree. no input: the code is the session's own, so nobody can read a subtree by
 * naming someone else's
 */
export const getMyTeam = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(async ({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		const { agentCode } = context.seat;
		// an admin who doesn't sell carries no code, so there is no line of the unit to narrow to
		if (!agentCode) return null;
		return readMyTeam(getDb(), agentCode, manilaDate());
	});

/**
 * the agent layout's read: whether the signed-in seat has anyone under them — what turns their own
 * screens into a leader's. no input: the code is the session's own
 */
export const getAgentArea = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readAgentAreaAs(getDb(), context.seat, manilaDate());
	});
