import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	writeActivities,
} from "@/activity/activity.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	carrierSnapshot,
	challenge,
	challengeMember,
	challengeRow,
	challengeRowRule,
	challengeRowVariant,
	client,
	napRow,
	recruit,
	recruitItem,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { scoreChallenge } from "./score-challenge.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const ALEX = "70180023";
const MIA = "70106992";

beforeEach(async () => {
	await db.batch([
		db.delete(challengeMember),
		db.delete(challengeRowVariant),
		db.delete(challengeRowRule),
		db.delete(challengeRow),
		db.delete(challenge),
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(client),
		db.delete(napRow),
		db.delete(carrierSnapshot),
		db.delete(user),
		// an added recruit has no sign-in to cascade from
		db.delete(recruit),
		db.delete(agent),
	]);
	await db.insert(agent).values([{ agentCode: ALEX }, { agentCode: MIA }]);
});

/** a row as composed: its base and dials, and what narrows it */
type RowDials = Omit<
	typeof challengeRow.$inferInsert,
	"id" | "challengeId" | "variantId"
> & {
	variants?: string[];
	rule?: Omit<typeof challengeRowRule.$inferInsert, "rowId">;
};

/** a challenge as the um would compose it, rows in the order given */
async function compose(
	id: string,
	window: { start: string; end: string; firstDaysFromCoded?: number },
	members: string[],
	rows: RowDials[],
) {
	await db.insert(challenge).values({
		id,
		title: id,
		startDate: window.start,
		endDate: window.end,
		firstDaysFromCoded: window.firstDaysFromCoded,
	});
	const rowId = (i: number) => `${id}-row-${i}`;
	await db.insert(challengeRow).values(
		rows.map(({ variants, rule, ...row }, i) => ({
			...row,
			id: rowId(i),
			challengeId: id,
		})),
	);
	const narrowed = rows.flatMap(({ variants = [] }, i) =>
		variants.map((variantId) => ({ rowId: rowId(i), variantId })),
	);
	if (narrowed.length > 0)
		await db.insert(challengeRowVariant).values(narrowed);
	const ruled = rows.flatMap(({ rule }, i) =>
		rule === undefined ? [] : [{ ...rule, rowId: rowId(i) }],
	);
	if (ruled.length > 0) await db.insert(challengeRowRule).values(ruled);
	await db
		.insert(challengeMember)
		.values(members.map((agentCode) => ({ challengeId: id, agentCode })));
}

const log = (count: number, draft: ActivityDraft) =>
	writeActivities(
		db,
		Array.from({ length: count }, () => activityWriteFor(draft)),
	);

const approaches = (agentCode: string, date: string, count: number) =>
	log(count, {
		agentCode,
		date,
		recordedBy: "agent",
		what: { funnelStep: "approached" },
	});

const APRIL = { start: "2026-04-01", end: "2026-04-30" };

/** april running man: 10 points per 25 approaches, 10 a day */
const APPROACH_ROW: RowDials = {
	funnelStep: "approached",
	pointsEach: 10,
	forEveryN: 25,
	dailyCap: 10,
	sortOrder: 0,
};

/**
 * april running man: 3 points a fb post, at most 2 posts a day. the dial is in points, so the
 * poster's two posts are a cap of 6
 */
const FB_POST_ROW: RowDials = {
	activityTypeId: "post",
	variants: ["post-where-fb-wall"],
	pointsEach: 3,
	dailyCap: 6,
	sortOrder: 1,
};

const posts = (
	agentCode: string,
	date: string,
	count: number,
	variantIds: string[],
) =>
	log(count, {
		agentCode,
		date,
		recordedBy: "agent",
		what: { activityTypeId: "post", variantIds },
	});

const pointsOf = async (challengeId: string, agentCode: string) => {
	const score = await scoreChallenge(db, challengeId);
	const member = score?.members.find((m) => m.agentCode === agentCode);
	if (member === undefined) throw new Error(`${agentCode} not scored`);
	return member;
};

it("pays 10 per 25 approaches, carrying the remainder across midnight", async () => {
	await compose("running-man", APRIL, [ALEX], [APPROACH_ROW]);
	// 20 then 5: neither day reaches 25 alone, together they do
	await approaches(ALEX, "2026-04-06", 20);
	await approaches(ALEX, "2026-04-07", 5);

	const alex = await pointsOf("running-man", ALEX);
	expect(alex.rows).toEqual([
		{ rowId: "running-man-row-0", count: 25, points: 10 },
	]);
	expect(alex.total).toBe(10);
});

it("caps a day at 10 points, and the excess never comes back the next day", async () => {
	await compose("running-man", APRIL, [ALEX], [APPROACH_ROW]);
	// 50 earns 20, capped to 10, and all 50 are spent; 20 the next day is short of 25
	await approaches(ALEX, "2026-04-06", 50);
	await approaches(ALEX, "2026-04-07", 20);

	const alex = await pointsOf("running-man", ALEX);
	expect(alex.rows).toEqual([
		{ rowId: "running-man-row-0", count: 70, points: 10 },
	]);
});

it("truncates the sum at the whole-challenge cap after each day's cap allowed it", async () => {
	await compose(
		"running-man",
		APRIL,
		[ALEX],
		[{ ...APPROACH_ROW, totalCap: 25 }],
	);
	// 50 earns 20, capped to 10; then 25 and 25 earn 10 each. 30 after the daily caps, cut to 25.
	// capping the raw 40 first would leave 25 and then lose day one's 10 to the daily cap: 15
	await approaches(ALEX, "2026-04-06", 50);
	await approaches(ALEX, "2026-04-07", 25);
	await approaches(ALEX, "2026-04-08", 25);

	const alex = await pointsOf("running-man", ALEX);
	expect(alex.rows).toEqual([
		{ rowId: "running-man-row-0", count: 100, points: 25 },
	]);
	expect(alex.total).toBe(25);
});

it("scores april running man per row: approaches and fb posts, each under its own cap", async () => {
	await compose("running-man", APRIL, [ALEX], [APPROACH_ROW, FB_POST_ROW]);
	await approaches(ALEX, "2026-04-06", 30);
	await posts(ALEX, "2026-04-06", 3, [
		"post-where-fb-wall",
		"post-for-branding",
	]);
	await approaches(ALEX, "2026-04-07", 20);
	await posts(ALEX, "2026-04-07", 1, ["post-where-fb-wall", "post-for-hiring"]);
	// a story is not a wall post
	await posts(ALEX, "2026-04-07", 4, ["post-where-fb-story"]);

	// approaches: 30 pays 10 and keeps 5; 5 + 20 pays 10 again. posts: 3 → 9, capped 6; 1 → 3
	const alex = await pointsOf("running-man", ALEX);
	expect(alex.rows).toEqual([
		{ rowId: "running-man-row-0", count: 50, points: 20 },
		{ rowId: "running-man-row-1", count: 4, points: 9 },
	]);
	expect(alex.total).toBe(29);
});

it("scores a unit-recorded row, which the activity tally deliberately skips", async () => {
	await compose(
		"show-ups",
		APRIL,
		[ALEX],
		[{ activityTypeId: "attend", pointsEach: 3, sortOrder: 0 }],
	);
	await log(2, {
		agentCode: ALEX,
		date: "2026-04-10",
		recordedBy: "unit",
		what: { activityTypeId: "attend" },
	});

	const alex = await pointsOf("show-ups", ALEX);
	expect(alex.rows).toEqual([{ rowId: "show-ups-row-0", count: 2, points: 6 }]);
});

it("pays a helper's borrowed row on an activity base and never on a funnel step", async () => {
	await compose(
		"helpers",
		APRIL,
		[ALEX, MIA],
		[
			{ activityTypeId: "practice-meeting", pointsEach: 5, sortOrder: 0 },
			{ funnelStep: "presented", pointsEach: 10, sortOrder: 1 },
		],
	);
	await db.insert(client).values({ id: "c1", agentCode: ALEX, alias: "Tita" });
	// alex's own two rows, each tagging mia as the helper
	await log(1, {
		agentCode: ALEX,
		date: "2026-04-10",
		recordedBy: "agent",
		what: { activityTypeId: "practice-meeting" },
		helpedBy: MIA,
	});
	await log(1, {
		agentCode: ALEX,
		date: "2026-04-10",
		recordedBy: "client_move",
		what: { funnelStep: "presented", clientId: "c1" },
		helpedBy: MIA,
	});

	expect((await pointsOf("helpers", ALEX)).rows).toEqual([
		{ rowId: "helpers-row-0", count: 1, points: 5 },
		{ rowId: "helpers-row-1", count: 1, points: 10 },
	]);
	expect((await pointsOf("helpers", MIA)).rows).toEqual([
		{ rowId: "helpers-row-0", count: 1, points: 5 },
		{ rowId: "helpers-row-1", count: 0, points: 0 },
	]);
});

it("narrows an activity row to one variant when the activity carries several", async () => {
	await compose(
		"booths",
		APRIL,
		[ALEX],
		[
			{
				activityTypeId: "booth",
				variants: ["booth-table-top"],
				pointsEach: 20,
				sortOrder: 0,
			},
			{ activityTypeId: "booth", pointsEach: 1, sortOrder: 1 },
		],
	);
	const booth = (variantId: string, count: number) =>
		log(count, {
			agentCode: ALEX,
			date: "2026-04-10",
			recordedBy: "agent",
			what: { activityTypeId: "booth", variantIds: [variantId] },
		});
	await booth("booth-table-top", 2);
	await booth("booth-finsem", 3);

	expect((await pointsOf("booths", ALEX)).rows).toEqual([
		{ rowId: "booths-row-0", count: 2, points: 40 },
		{ rowId: "booths-row-1", count: 5, points: 5 },
	]);
});

it("scores nothing off a corrected-away row or a removed one", async () => {
	await compose(
		"running-man",
		APRIL,
		[ALEX],
		[{ funnelStep: "approached", pointsEach: 1, sortOrder: 0 }],
	);
	const draft: ActivityDraft = {
		agentCode: ALEX,
		date: "2026-04-10",
		recordedBy: "agent",
		what: { funnelStep: "approached" },
	};
	const corrected = activityWriteFor(draft);
	const removed = activityWriteFor(draft);
	await writeActivities(db, [corrected, removed]);
	// the correction moves the approach out of the window; the removal stands in for nothing
	await writeActivities(db, [
		{
			...activityWriteFor({ ...draft, date: "2026-05-02" }),
			supersedesId: corrected.id,
		},
		{ ...activityWriteFor(draft), supersedesId: removed.id, removal: true },
	]);

	expect((await pointsOf("running-man", ALEX)).rows).toEqual([
		{ rowId: "running-man-row-0", count: 0, points: 0 },
	]);
});

it("scores two challenges over the same days for the same agent, each on its own", async () => {
	await compose("running-man", APRIL, [ALEX], [APPROACH_ROW]);
	await compose(
		"sprint",
		{ start: "2026-04-07", end: "2026-04-07" },
		[ALEX],
		[{ funnelStep: "approached", pointsEach: 1, dailyCap: 15, sortOrder: 0 }],
	);
	await approaches(ALEX, "2026-04-06", 20);
	await approaches(ALEX, "2026-04-07", 20);

	// running man: 20 + 20 pays 10 once, 15 carried. sprint: its one day's 20, capped to 15
	expect(await pointsOf("running-man", ALEX)).toEqual({
		agentCode: ALEX,
		rows: [{ rowId: "running-man-row-0", count: 40, points: 10 }],
		total: 10,
	});
	expect(await pointsOf("sprint", ALEX)).toEqual({
		agentCode: ALEX,
		rows: [{ rowId: "sprint-row-0", count: 20, points: 15 }],
		total: 15,
	});
});

/** a nap import for issued rows to hang off */
async function aSnapshot() {
	await db.insert(user).values({
		id: "um",
		name: "UM",
		email: "um@example.test",
		role: "um",
		status: "active",
	});
	await db.insert(carrierSnapshot).values({
		id: "snap",
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999",
		coverageFrom: "2026-04-01",
		coverageTo: "2026-05-31",
		importedBy: "um",
	});
}

const nap = (
	agentCode: string,
	policyNumber: string,
	transactionDate: string,
	accountType: string,
	api = 1000,
) => ({
	policyNumber,
	transactionDate,
	accountType,
	agentCode,
	agentName: agentCode,
	contractTypeCode: "PHP",
	api,
	ccCredit: 1,
	snapshotId: "snap",
});

it("counts issued off the import: IS transactions in the window, one per policy", async () => {
	await compose(
		"issued",
		APRIL,
		[ALEX],
		[{ funnelStep: "issued", pointsEach: 50, sortOrder: 0 }],
	);
	await aSnapshot();
	await db.insert(napRow).values([
		nap(ALEX, "P1", "2026-04-06", "IS"),
		// a second transaction on the same policy is the same issue
		nap(ALEX, "P1", "2026-04-08", "IS"),
		nap(ALEX, "P2", "2026-04-08", "IS"),
		nap(ALEX, "P3", "2026-04-08", "EN"),
		nap(ALEX, "P5", "2026-05-01", "IS"),
		nap(MIA, "P4", "2026-04-08", "IS"),
	]);

	expect((await pointsOf("issued", ALEX)).rows).toEqual([
		{ rowId: "issued-row-0", count: 2, points: 100 },
	]);
});

it("narrows a row to activities carrying every variant it names, across two axes", async () => {
	await compose(
		"fb-branding",
		APRIL,
		[ALEX],
		[
			{
				activityTypeId: "post",
				variants: ["post-where-fb-wall", "post-for-branding"],
				pointsEach: 1,
				sortOrder: 0,
			},
		],
	);
	await posts(ALEX, "2026-04-06", 2, [
		"post-where-fb-wall",
		"post-for-branding",
	]);
	await posts(ALEX, "2026-04-06", 3, ["post-where-fb-wall", "post-for-hiring"]);
	await posts(ALEX, "2026-04-06", 4, [
		"post-where-instagram",
		"post-for-branding",
	]);

	expect((await pointsOf("fb-branding", ALEX)).rows).toEqual([
		{ rowId: "fb-branding-row-0", count: 2, points: 2 },
	]);
});

const attends = (agentCode: string, date: string, variantIds: string[]) =>
	log(1, {
		agentCode,
		date,
		recordedBy: "agent",
		what: { activityTypeId: "attend", variantIds },
	});

it("counts a day with any match once under count days, so for every 5 needs five days", async () => {
	await compose(
		"quotes",
		APRIL,
		[ALEX, MIA],
		[
			{
				activityTypeId: "unit-gc",
				variants: ["unit-gc-quote-thread"],
				rule: { countDays: true },
				pointsEach: 1,
				forEveryN: 5,
				sortOrder: 0,
			},
		],
	);
	const quote = (agentCode: string, date: string, count: number) =>
		log(count, {
			agentCode,
			date,
			recordedBy: "agent",
			what: { activityTypeId: "unit-gc", variantIds: ["unit-gc-quote-thread"] },
		});
	await quote(ALEX, "2026-04-06", 5);
	for (const day of ["06", "07", "08", "09", "10"]) {
		await quote(MIA, `2026-04-${day}`, 2);
	}

	expect((await pointsOf("quotes", ALEX)).rows).toEqual([
		{ rowId: "quotes-row-0", count: 1, points: 0 },
	]);
	expect((await pointsOf("quotes", MIA)).rows).toEqual([
		{ rowId: "quotes-row-0", count: 5, points: 1 },
	]);
});

it("counts an issued row under an api floor only for policies whose issued api reaches it", async () => {
	await compose(
		"big-case",
		APRIL,
		[ALEX],
		[
			{
				funnelStep: "issued",
				rule: { minApi: 3_600_000 },
				pointsEach: 1,
				sortOrder: 0,
			},
		],
	);
	await aSnapshot();
	await db.insert(napRow).values([
		nap(ALEX, "P1", "2026-04-06", "IS", 36_000),
		nap(ALEX, "P2", "2026-04-06", "IS", 35_999.99),
		// a policy's issue rows sum: 20,000 and 16,000 is one 36,000 case
		nap(ALEX, "P3", "2026-04-07", "IS", 20_000),
		nap(ALEX, "P3", "2026-04-09", "IS", 16_000),
	]);

	expect((await pointsOf("big-case", ALEX)).rows).toEqual([
		{ rowId: "big-case-row-0", count: 2, points: 2 },
	]);
});

/** someone who signed up from `invitedBy`'s link; `verified` is whether they have signed in since */
async function aRecruit(
	id: string,
	invitedBy: string,
	signedUpOn: string,
	verified: boolean,
) {
	await db.insert(user).values({
		id,
		name: id,
		email: `${id}@example.test`,
		emailVerified: verified,
		role: "recruit",
		status: "active",
	});
	await db
		.insert(recruit)
		.values({ id, userId: id, invitedBy, via: "link", signedUpOn });
}

/** someone an agent added by name, who is not on the app */
async function anAddedRecruit(id: string, invitedBy: string) {
	await db.insert(recruit).values({
		id,
		name: id,
		invitedBy,
		via: "added",
		signedUpOn: "2026-03-01",
	});
}

/** the recruit's career preview ticked, by a session the um marked or an agent's table top */
const previewed = (
	recruitId: string,
	doneOn: string,
	via: "session" | "table-top",
) =>
	db.insert(recruitItem).values({
		recruitId,
		itemId: "career-preview-attended",
		doneOn,
		via,
	});

it("counts a career-preview row off the member's recruits ticked through a career preview in the window, never a sign-up alone", async () => {
	await compose(
		"previews",
		APRIL,
		[ALEX, MIA],
		[{ funnelStep: "career-preview", pointsEach: 2, sortOrder: 0 }],
	);
	// a session the um marked counts whoever the recruit is: the um attests it
	await anAddedRecruit("added-at-session", ALEX);
	await previewed("added-at-session", "2026-04-06", "session");
	await aRecruit("unverified-at-session", ALEX, "2026-03-01", false);
	await previewed("unverified-at-session", "2026-04-07", "session");
	// a table top is the agent's own word, so it waits for the recruit's sign-in
	await aRecruit("signed-in-table-top", ALEX, "2026-03-01", true);
	await previewed("signed-in-table-top", "2026-04-08", "table-top");
	await anAddedRecruit("added-table-top", ALEX);
	await previewed("added-table-top", "2026-04-08", "table-top");
	await aRecruit("unverified-table-top", ALEX, "2026-03-01", false);
	await previewed("unverified-table-top", "2026-04-08", "table-top");
	// signed up and signed in inside the window, never ticked
	await aRecruit("signed-up-only", ALEX, "2026-04-10", true);
	// signed up inside the window, previewed after it
	await aRecruit("after-the-window", ALEX, "2026-04-10", true);
	await previewed("after-the-window", "2026-05-01", "session");
	await anAddedRecruit("mias", MIA);
	await previewed("mias", "2026-04-30", "session");

	expect((await pointsOf("previews", ALEX)).rows).toEqual([
		{ rowId: "previews-row-0", count: 3, points: 6 },
	]);
	expect((await pointsOf("previews", MIA)).rows).toEqual([
		{ rowId: "previews-row-0", count: 1, points: 2 },
	]);
});

it("counts a career-preview row by the day previewed, however long before it the recruit signed up", async () => {
	await compose(
		"previews",
		APRIL,
		[ALEX],
		[{ funnelStep: "career-preview", pointsEach: 1, sortOrder: 0 }],
	);
	await aRecruit("signed-up-in-march", ALEX, "2026-03-02", true);
	await previewed("signed-up-in-march", "2026-04-01", "table-top");

	expect((await pointsOf("previews", ALEX)).rows).toEqual([
		{ rowId: "previews-row-0", count: 1, points: 1 },
	]);
});

it("counts every row only within a member's first 30 days from coded, and nothing for a member never coded", async () => {
	await compose(
		"kash",
		{ start: "2026-04-01", end: "2026-05-31", firstDaysFromCoded: 30 },
		[ALEX, MIA],
		[
			{ funnelStep: "approached", pointsEach: 1, sortOrder: 0 },
			{ activityTypeId: "attend", pointsEach: 1, sortOrder: 1 },
			{ funnelStep: "issued", pointsEach: 1, sortOrder: 2 },
			{ funnelStep: "career-preview", pointsEach: 1, sortOrder: 3 },
		],
	);
	// day one is 2 april, so 1 may is day 30 and 2 may day 31. mia has no appointment date
	await db
		.update(agent)
		.set({ appointmentDate: "2026-04-02" })
		.where(eq(agent.agentCode, ALEX));
	await aSnapshot();
	for (const [agentCode, suffix] of [
		[ALEX, "a"],
		[MIA, "m"],
	] as const) {
		for (const date of ["2026-04-01", "2026-05-01", "2026-05-02"]) {
			await approaches(agentCode, date, 1);
			await attends(agentCode, date, []);
			await db
				.insert(napRow)
				.values(nap(agentCode, `P-${suffix}-${date}`, date, "IS"));
			await aRecruit(`${suffix}-${date}`, agentCode, date, true);
			await previewed(`${suffix}-${date}`, date, "session");
		}
	}

	const day30Only = (row: number) => ({
		rowId: `kash-row-${row}`,
		count: 1,
		points: 1,
	});
	expect(await pointsOf("kash", ALEX)).toEqual({
		agentCode: ALEX,
		rows: [day30Only(0), day30Only(1), day30Only(2), day30Only(3)],
		total: 4,
	});
	expect((await pointsOf("kash", MIA)).total).toBe(0);
});
