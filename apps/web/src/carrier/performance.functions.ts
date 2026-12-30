import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readPerformance } from "./performance.server";
import { performanceInput } from "./performance-inputs";

/**
 * the unit's production over the period the toggle picked (spec/product.md §5, Performance). the
 * day is read here rather than sent, so a tab left open overnight can't pin the screen to yesterday
 */
export const getPerformance = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(performanceInput)
	.handler(({ data }) => {
		// no-store: an edited target has to show on the next read
		setResponseHeader("Cache-Control", "no-store");
		return readPerformance(getDb(), { ...data, date: manilaDate() });
	});
