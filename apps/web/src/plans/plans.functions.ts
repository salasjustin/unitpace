import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	addPlan,
	readPlans,
	restorePlan,
	retirePlan,
	savePlan,
} from "./plans.server";
import {
	addPlanInput,
	planKeyInput,
	savePlanByCodeInput,
} from "./plans-inputs";

/** no-store: a write has to show on the next read, and only the um may make this one */
export const getPlans = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => {
		setResponseHeader("Cache-Control", "no-store");
		return readPlans(getDb());
	});

// DuplicatePlanError and UnknownPlanError do not survive the wire, their messages do: every write
// below lets one propagate, and the browser catches a plain Error carrying the server's wording

/** *Add a plan*, by hand or from Update's handover */
export const addUnitPlan = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addPlanInput)
	.handler(({ data }) => addPlan(getDb(), data));

export const saveUnitPlan = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(savePlanByCodeInput)
	.handler(({ data }) => savePlan(getDb(), data.napCode, data.values));

/** the day the plan is claimed on is read here, so a tab left open overnight can't date it */
export const retireUnitPlan = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(planKeyInput)
	.handler(({ data }) => retirePlan(getDb(), data.napCode, manilaDate()));

export const restoreUnitPlan = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(planKeyInput)
	.handler(({ data }) => restorePlan(getDb(), data.napCode));
