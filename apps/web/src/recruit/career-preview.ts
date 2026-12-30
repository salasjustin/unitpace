import { and, eq, isNull, ne, or } from "drizzle-orm";
import { recruitItem, user } from "@/db/schema";

/** the journey item a career preview ticks, by session or table top; seeded by migration 0001_furnish_the_catalogue_and_journey */
export const CAREER_PREVIEW_ITEM = "career-preview-attended";

/**
 * a career preview that counts, over `recruit_item` with the recruit's `user` left-joined. a session
 * the um marked counts whoever the recruit is, since the um attests it; an agent's table top is
 * their own word, so it counts once the recruit has signed in. a tick with no route is the um's own,
 * ticked from the recruit's page with no session held, or one that predates the column
 */
export const countedCareerPreview = and(
	eq(recruitItem.itemId, CAREER_PREVIEW_ITEM),
	or(
		isNull(recruitItem.via),
		ne(recruitItem.via, "table-top"),
		eq(user.emailVerified, true),
	),
);
