import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import {
	addTypedOccupation,
	foldTypedOccupation,
	leaveTypedOccupation,
	readOccupationSweep,
} from "./occupation-sweep.server";
import {
	addTypedOccupationInput,
	foldTypedOccupationInput,
	leaveTypedOccupationInput,
} from "./occupation-sweep-inputs";

/** the sweep's read: what agents typed with its client count, and the list to fold into */
export const getOccupationSweep = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => readOccupationSweep(getDb()));

/**
 * the three answers, each an endpoint reachable without the screen that draws it — so the seat is
 * the middleware's to say and `mayComposeCatalogue`, asked again inside the write, is the one a
 * test can call
 */
export const addOccupation = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addTypedOccupationInput)
	.handler(({ data, context }) =>
		addTypedOccupation(getDb(), { ...data, actor: context.seat.role }),
	);

export const foldOccupation = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(foldTypedOccupationInput)
	.handler(({ data, context }) =>
		foldTypedOccupation(getDb(), { ...data, actor: context.seat.role }),
	);

export const leaveOccupation = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(leaveTypedOccupationInput)
	.handler(({ data, context }) =>
		leaveTypedOccupation(getDb(), { ...data, actor: context.seat.role }),
	);
