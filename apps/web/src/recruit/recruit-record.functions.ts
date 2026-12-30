import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { authDeps } from "@/auth/get-auth.server";
import { convertRecruitToAgent } from "@/auth/recruit-conversion.server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	addUnitRecruit,
	readSameAsChoices,
	removeRecruit,
} from "./off-app.server";
import { addUnitRecruitInput, linkRecruitInput } from "./off-app-inputs";
import {
	readRecruit,
	setRecruitAgentCode,
	setRecruitExamRoute,
	untickRecruitItem,
} from "./recruit-record.server";
import {
	recruitRef,
	setRecruitAgentCodeInput,
	setRecruitExamRouteInput,
	tickRecruitItemInput,
	untickRecruitItemInput,
} from "./recruit-record-inputs";
import { linkRecruitAndEmail } from "./session-email.server";
import { tickRecruitItemAndEmail } from "./step-email.server";

/**
 * one recruit's page, with the records added by hand its sign-up could be the same person as; null
 * for an id no recruit holds, the route's not found
 */
export const getRecruit = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(recruitRef)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		const db = getDb();
		const [page, sameAs] = await Promise.all([
			readRecruit(db, data.recruitId, manilaDate()),
			readSameAsChoices(db, data.recruitId),
		]);
		return page && { ...page, sameAs };
	});

/**
 * every write is an endpoint reachable without the screen, so the seat is the middleware's to say
 * and each write refuses an agent a second time through the actor it is handed. a recruit's
 * session is no seat, so the middleware turns it away before any of them runs
 */
export const tickRecruitJourneyItem = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(tickRecruitItemInput)
	.handler(({ data, context }) =>
		tickRecruitItemAndEmail(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

export const untickRecruitJourneyItem = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(untickRecruitItemInput)
	.handler(({ data, context }) =>
		untickRecruitItem(getDb(), { ...data, actor: context.seat.role }),
	);

export const setRecruitRoute = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setRecruitExamRouteInput)
	.handler(({ data, context }) =>
		setRecruitExamRoute(getDb(), { ...data, actor: context.seat.role }),
	);

export const setRecruitCode = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setRecruitAgentCodeInput)
	.handler(({ data, context }) =>
		setRecruitAgentCode(getDb(), { ...data, actor: context.seat.role }),
	);

/** the recruit's own sign-in becomes an agent seat; their sessions end, so they sign in again */
export const makeRecruitAnAgent = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(recruitRef)
	.handler(({ data, context }) =>
		convertRecruitToAgent(getDb(), { ...data, actor: context.seat.role }),
	);

/** someone not on the app, added by name with the agent who invited them */
export const addRecruitByHand = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addUnitRecruitInput)
	.handler(({ data, context }) =>
		addUnitRecruit(
			getDb(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);

/** a record added by hand by mistake, while it holds no sign-in and no step done */
export const removeRecruitByHand = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(recruitRef)
	.handler(({ data, context }) =>
		removeRecruit(getDb(), { ...data, actor: context.seat.role }),
	);

/**
 * a sign-up is the person a record added by hand stood for: the sign-up keeps both histories, and
 * is invited to an upcoming career preview the other was down for
 */
export const linkRecruitToSignUp = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(linkRecruitInput)
	.handler(({ data, context }) =>
		linkRecruitAndEmail(
			authDeps(),
			{ ...data, actor: context.seat.role },
			manilaDate(),
		),
	);
