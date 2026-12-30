import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { authDeps } from "@/auth/get-auth.server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	markSessionAttendance,
	readRecruitSessions,
} from "./recruit-session.server";
import {
	cancelRecruitSessionInput,
	editRecruitSessionInput,
	markSessionAttendanceInput,
	scheduleRecruitSessionInput,
} from "./recruit-session-inputs";
import {
	cancelRecruitSessionAndEmail,
	editRecruitSessionAndEmail,
	scheduleRecruitSessionAndEmail,
} from "./session-email.server";

/** the sessions page, for the admin and the um: every recruit's sessions are the unit's */
export const getRecruitSessions = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => {
		setResponseHeader("Cache-Control", "no-store");
		return readRecruitSessions(getDb(), manilaDate());
	});

/**
 * each write is an endpoint reachable without the screen: the middleware turns away a recruit's
 * session and an agent's is refused again inside the write through the actor it is handed
 */
export const scheduleSession = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(scheduleRecruitSessionInput)
	.handler(({ data, context }) =>
		scheduleRecruitSessionAndEmail(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

export const editSession = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(editRecruitSessionInput)
	.handler(({ data, context }) =>
		editRecruitSessionAndEmail(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

export const cancelSession = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(cancelRecruitSessionInput)
	.handler(({ data, context }) =>
		cancelRecruitSessionAndEmail(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

export const markAttendance = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(markSessionAttendanceInput)
	.handler(({ data, context }) =>
		markSessionAttendance(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);
