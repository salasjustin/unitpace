import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { authDeps } from "@/auth/get-auth.server";
import { seatRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readInvitation } from "./invitation.server";
import { invitationInput } from "./invitation-inputs";
import { readMyRecruitsAs } from "./my-recruits.server";
import { addMyRecruit } from "./off-app.server";
import { addMyRecruitInput } from "./off-app-inputs";
import { logTableTopInput } from "./recruit-record-inputs";
import { logTableTopAndEmail } from "./step-email.server";

/** public, for the join landing: who invited the visitor, or null — the route's not found */
export const getInvitation = createServerFn({ method: "GET" })
	.validator(invitationInput)
	.handler(({ data }) => readInvitation(getDb(), data.token, manilaDate()));

/** the signed-in agent's Recruits page; null for a seat with no agent code, the route's not found */
export const getMyRecruits = createServerFn({ method: "GET" })
	.middleware([seatRequired])
	.handler(({ context }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readMyRecruitsAs(
			getDb(),
			context.seat,
			manilaDate(),
			authDeps().env.BETTER_AUTH_URL,
		);
	});

/** someone not on the app, added by the agent to their own recruits by name */
export const addMyRecruitByHand = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(addMyRecruitInput)
	.handler(({ data, context }) =>
		addMyRecruit(
			getDb(),
			{ ...data, agentCode: context.seat.agentCode },
			manilaDate(),
		),
	);

/** the agent's table top on one of their own recruits: the career preview done that way */
export const logMyTableTop = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(logTableTopInput)
	.handler(({ data, context }) =>
		logTableTopAndEmail(
			authDeps(),
			{ ...data, agentCode: context.seat.agentCode },
			manilaDate(),
		),
	);
