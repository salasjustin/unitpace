import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import {
	readRecruitmentPage,
	readSalesPage,
	readUnitEventsPage,
} from "./activities.server";
import {
	recruitmentTabInput,
	salesPageInput,
	unitEventsPageInput,
} from "./activities-inputs";

// each tab reads the day here rather than taking it, so a tab left open overnight can't pin the
// screen to yesterday; no-store, since a counter tapped since the last read has to show

/**
 * the Sales page (spec/product.md §5) in one call, over the period production's toggle reads, with
 * the agent filter. um-only, since the agent code narrowing it is the caller's argument
 */
export const getSalesPage = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(salesPageInput)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readSalesPage(getDb(), { ...data, date: manilaDate() });
	});

/**
 * the Recruitment page in one call: its funnel, its recruits and the agent filter. um-only, since
 * the agent code narrowing it is the caller's argument
 */
export const getRecruitmentPage = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(recruitmentTabInput)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readRecruitmentPage(getDb(), manilaDate(), data);
	});

/**
 * Activities' unit events section and the agent filter in one call. um-only, since the agent code
 * narrowing it is the caller's argument
 */
export const getUnitEventsPage = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(unitEventsPageInput)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readUnitEventsPage(getDb(), manilaDate(), data);
	});
