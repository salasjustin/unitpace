import * as z from "zod";
import { agentCodeInput, catalogueId } from "@/activity/activity-inputs";
import { createActivityInput } from "@/activity/catalogue-inputs";
import { CLIENT_STEPS } from "@/activity/funnels";
import type { ChallengeStep } from "@/db/schema";
import { PRESET_IDS } from "./presets";

const TITLE = "Enter a title";

const challengeTitle = z.string(TITLE).trim().min(1, TITLE).max(120);

/** a manila calendar date, as the challenge's window stores it */
const windowDate = z.iso.date("Pick a date");

const window = z.object({ startDate: windowDate, endDate: windowDate });

/** both dates are inclusive, so an end on the start is a one-day challenge */
const inOrder = <S extends z.ZodType<z.infer<typeof window>>>(schema: S) =>
	schema.refine((dates) => dates.endDate >= dates.startDate, {
		message: "End on or after the start",
		path: ["endDate"],
	});

export const createChallengeInput = inOrder(
	window.extend({ title: challengeTitle }),
);

/** a uuid the create minted; never prose */
const challengeId = z.uuid();

/** one of the posters, or one of the unit's own challenges; never both */
const challengeSource = z.union([
	z.strictObject({ preset: z.enum(PRESET_IDS) }),
	z.strictObject({ challengeId }),
]);

export const createChallengeFromInput = inOrder(
	window.extend({ title: challengeTitle, source: challengeSource }),
);

export const renameChallengeInput = z.object({
	challengeId,
	title: challengeTitle,
});

export const rescheduleChallengeInput = inOrder(window.extend({ challengeId }));

export const deleteChallengeInput = z.object({ challengeId });

/** well past any activity's axes; the write checks each against the activity */
const MAX_VARIANTS = 20;

/** every variant an activity must carry to count; none is the whole activity */
const variantIds = z.array(catalogueId).max(MAX_VARIANTS);

/**
 * what a row is based on. a purpose tag narrows an approach and is never one; neither is a base
 * naming both. a step has no variants, so its arm takes none
 */
const rowBase = z.union([
	z.strictObject({
		funnelStep: z.enum([
			"approached",
			"presented",
			"closed",
			"submitted",
			"issued",
			"career-preview",
		] satisfies ChallengeStep[]),
	}),
	z.strictObject({ activityTypeId: catalogueId, variantIds }),
]);

const POINTS = "Enter the points, a whole number above 0";

/** a whole positive count or points figure; a lax ceiling so a slipped key cannot overflow a total */
const dial = (message: string) =>
	z.int(message).min(1, message).max(1_000_000, message);

/**
 * every dial, always sent: null is no such dial and never 0. points each is required — an unpriced
 * row arrives empty for the um to fill, and a 0 would say the unit decided it is worth nothing
 */
export const rowDials = z.object({
	pointsEach: dial(POINTS),
	forEveryN: dial("Enter how many, a whole number above 0").nullable(),
	dailyCap: dial("Enter a cap in points, a whole number above 0").nullable(),
	totalCap: dial("Enter a cap in points, a whole number above 0").nullable(),
});

const API_FLOOR = "Enter the API, an amount above 0";

/**
 * a row's conditions beyond its variants; null is no such condition. the api floor is in whole
 * centavos, and a base other than issued is the write's to refuse, since an edit's base is stored
 */
const rowRule = z.object({
	countDays: z.boolean(),
	minApi: z
		.int(API_FLOOR)
		.min(1, API_FLOOR)
		.max(100_000_000_000, API_FLOOR)
		.nullable(),
});

const clientStep = z.enum(CLIENT_STEPS, "Pick a step");

const IDLE_DAYS = "Enter the days, 1 to 3650";

/**
 * which clients a client-step row pays for; null is no such condition. the occupation is an id off
 * the unit's list and a base no client moves through is the write's to refuse, both being stored.
 * a never step at or before the one got as far as matches no client, so it is refused here
 */
export const rowClient = z
	.object({
		occupationId: catalogueId.nullable(),
		reachedStep: clientStep.nullable(),
		neverStep: clientStep.nullable(),
		idleDays: z
			.int(IDLE_DAYS)
			.min(1, IDLE_DAYS)
			.max(3650, IDLE_DAYS)
			.nullable(),
	})
	.refine(
		({ reachedStep, neverStep }) =>
			reachedStep === null ||
			neverStep === null ||
			CLIENT_STEPS.indexOf(neverStep) > CLIENT_STEPS.indexOf(reachedStep),
		{
			message: "Pick a step past the one they got as far as",
			path: ["neverStep"],
		},
	);

/** left out on a row nothing narrows: a new row has no rule or clients a missing key could clear */
export const addChallengeRowInput = rowDials.extend({
	challengeId,
	base: rowBase,
	rule: rowRule.optional(),
	client: rowClient.nullable().optional(),
});

/**
 * a row made on an activity made in the same step, which lands in the catalogue like any other. a
 * new activity holds no variant yet, and it is never issued, so neither narrows it
 */
export const addOnTheSpotRowInput = rowDials.extend({
	challengeId,
	activity: createActivityInput,
	rule: rowRule.omit({ minApi: true }).optional(),
});

const rowId = z.uuid();

/**
 * the dials, variants and rule together, always sent: a dropped key never reads as a clear. the
 * client conditions are the one exception — left out, the row keeps its own, so an editor that does
 * not draw them never clears them; null clears them
 */
export const editChallengeRowInput = rowDials.extend({
	rowId,
	variantIds,
	rule: rowRule,
	client: rowClient.nullable().optional(),
});

export const deleteChallengeRowInput = z.object({ rowId });

/** well past any challenge's row count; the batch holds one statement a row */
const MAX_ROWS = 50;

export const reorderChallengeRowsInput = z.object({
	challengeId,
	rowIds: z.array(rowId).max(MAX_ROWS),
});

const HEADING = "Enter a heading";

/** a heading the um types over the challenge's rows, apart from the unit's category names */
const groupName = z
	.string(HEADING)
	.trim()
	.min(1, HEADING)
	.max(60, "Keep a heading to 60 characters");

/** a uuid the group's create minted */
const groupId = z.uuid();

export const createChallengeGroupInput = z.object({
	challengeId,
	name: groupName,
});

export const renameChallengeGroupInput = z.object({ groupId, name: groupName });

/** well past any challenge's headings; the batch holds one statement a group */
const MAX_GROUPS = 20;

export const reorderChallengeGroupsInput = z.object({
	challengeId,
	groupIds: z.array(groupId).max(MAX_GROUPS),
});

export const deleteChallengeGroupInput = z.object({ groupId });

/** at most a year of days; null is no such window, always sent so a dropped key never reads as a clear */
export const setChallengeFirstDaysInput = z.object({
	challengeId,
	days: z
		.int("Enter the days, 1 to 365")
		.min(1, "Enter the days, 1 to 365")
		.max(365, "Enter the days, 1 to 365")
		.nullable(),
});

/** null takes the row out of any group; always sent, so a dropped key never reads as a clear */
export const setChallengeRowGroupInput = z.object({
	rowId,
	groupId: groupId.nullable(),
});

/** past any unit's roster; the write chunks its inserts under d1's parameter ceiling */
const MAX_MEMBERS = 200;

export const setChallengeMembersInput = z.object({
	challengeId,
	agentCodes: z.array(agentCodeInput).max(MAX_MEMBERS),
});

/** one agent into a challenge, beside whoever is in it already */
export const addChallengeMemberInput = z.object({
	challengeId,
	agentCode: agentCodeInput,
});

/** the route's param as typed into the address bar: an id no challenge holds reads as not found, not as a bad request */
export const readChallengeInput = z.object({
	challengeId: z.string().min(1).max(80),
});

/** a goal is points each member meets on their own, or none. a goal of 0 is met before the challenge starts */
const challengeGoal = z
	.object({
		points: dial("Enter the goal in points, a whole number above 0"),
	})
	.nullable();

export const setChallengeGoalInput = z.object({
	challengeId,
	goal: challengeGoal,
});

const PRIZE = "Keep the prize to 120 characters";

/** words only: nothing the app holds is owed or paid. a cleared line is no prize, never a blank one */
const challengePrize = z
	.string(PRIZE)
	.trim()
	.max(120, PRIZE)
	.nullable()
	.transform((prize) => prize || null);

export const setChallengePrizeInput = z.object({
	challengeId,
	prize: challengePrize,
});
