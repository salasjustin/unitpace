import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import {
	addJourneyItem,
	moveJourneyItem,
	readJourney,
	renameJourneyItem,
	reorderJourneyItems,
} from "./journey.server";
import {
	addJourneyItemInput,
	moveJourneyItemInput,
	renameJourneyItemInput,
	reorderJourneyItemsInput,
} from "./journey-inputs";

/** the admin's recruit journey: the funnel's eight groups, each with its items in order */
export const getJourney = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => readJourney(getDb()));

/**
 * every write is an endpoint reachable without the screen, so the seat is the middleware's to say
 * and each write refuses an agent a second time through the actor it is handed
 */
export const addRecruitJourneyItem = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addJourneyItemInput)
	.handler(({ data, context }) =>
		addJourneyItem(getDb(), { ...data, actor: context.seat.role }),
	);

export const renameRecruitJourneyItem = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameJourneyItemInput)
	.handler(({ data, context }) =>
		renameJourneyItem(getDb(), { ...data, actor: context.seat.role }),
	);

export const reorderRecruitJourneyItems = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(reorderJourneyItemsInput)
	.handler(({ data, context }) =>
		reorderJourneyItems(getDb(), { ...data, actor: context.seat.role }),
	);

export const moveRecruitJourneyItem = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(moveJourneyItemInput)
	.handler(({ data, context }) =>
		moveJourneyItem(getDb(), { ...data, actor: context.seat.role }),
	);
