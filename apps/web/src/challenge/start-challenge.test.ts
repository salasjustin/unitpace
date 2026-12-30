import { eq } from "drizzle-orm";
import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	it,
	onTestFinished,
} from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	writeActivities,
} from "@/activity/activity.server";
import { deleteActivity } from "@/activity/compose-catalogue.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityType,
	activityVariant,
	activityVariantChoice,
	agent,
	carrierSnapshot,
	challenge,
	napRow,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	addChallengeRow,
	createChallenge,
	createChallengeGroup,
	readChallenge,
	setChallengeFirstDays,
	setChallengeGoal,
	setChallengeMembers,
	setChallengePrize,
	setChallengeRowGroup,
} from "./compose-challenge.server";
import { PRESETS, type PresetId } from "./presets";
import { scoreChallenge } from "./score-challenge.server";
import { createChallengeFrom, readPresets } from "./start-challenge.server";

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
const asUm = { actor: "um" } as const;

beforeEach(async () => {
	await db.batch([
		db.delete(challenge),
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(napRow),
		db.delete(carrierSnapshot),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values({ agentCode: ALEX });
});

const log = (count: number, draft: Omit<ActivityDraft, "agentCode">) =>
	writeActivities(
		db,
		Array.from({ length: count }, () =>
			activityWriteFor({ agentCode: ALEX, ...draft }),
		),
	);

const posts = (date: string, count: number, ...variantIds: string[]) =>
	log(count, {
		date,
		recordedBy: "agent",
		what: { activityTypeId: "post", variantIds },
	});

const attends = (date: string, ...variantIds: string[]) =>
	log(1, {
		date,
		recordedBy: "unit",
		what: { activityTypeId: "attend", variantIds },
	});

const approaches = (date: string, count: number) =>
	log(count, { date, recordedBy: "agent", what: { funnelStep: "approached" } });

/** a challenge from the preset with alex its one member, and alex's points on each row by its line */
async function fromPreset(
	preset: PresetId,
	window: { startDate: string; endDate: string },
) {
	const made = await createChallengeFrom(db, {
		...asUm,
		source: { preset },
		title: preset,
		...window,
	});
	if (!made.ok) throw new Error(made.reason);
	await setChallengeMembers(db, {
		...asUm,
		challengeId: made.id,
		agentCodes: [ALEX],
	});
	return {
		made,
		pointsByLine: async () => {
			const lines = PRESETS.find((one) => one.id === preset)?.rows ?? [];
			const score = await scoreChallenge(db, made.id);
			const rows = score?.members[0]?.rows ?? [];
			return Object.fromEntries(
				rows.map((row, i) => [lines[i]?.name, row.points]),
			);
		},
	};
}

it("offers the three posters on a database with only migrations applied, every row found", async () => {
	const { posters } = await readPresets(db);

	expect(posters.map((poster) => poster.title)).toEqual([
		"April Running Man",
		"Reward Yourself",
		"Rookie K.A.S.H Passport",
	]);
	for (const poster of posters) {
		expect(poster.rows.length).toBeGreaterThan(0);
		expect(poster.rows.filter((row) => row.missing !== null)).toEqual([]);
	}
});

it("scores april running man's per-day caps: fb posts at 3 up to 2 a day, 10 per 25 approaches up to 10 a day", async () => {
	const { made, pointsByLine } = await fromPreset("running-man", {
		startDate: "2026-04-01",
		endDate: "2026-04-15",
	});
	await posts("2026-04-06", 3, "post-where-fb-wall", "post-for-branding");
	await posts("2026-04-07", 1, "post-where-fb-wall", "post-for-branding");
	// a story is its own line, and a wall post for hiring is neither
	await posts("2026-04-06", 3, "post-where-fb-story");
	await posts("2026-04-06", 1, "post-where-fb-wall", "post-for-hiring");
	// 60 is two 25s, capped at one; the 10 over carries into the next day's 20
	await approaches("2026-04-06", 60);
	await approaches("2026-04-07", 20);

	expect(await pointsByLine()).toMatchObject({
		"FB post branding": 9,
		"FB story": 6,
		"25 selling or recruitment approaches": 20,
		"Attend trainings": 0,
	});
	// the poster names no goal number
	expect((await readChallenge(db, made.id))?.goal).toBeNull();
});

it("scores reward yourself as once-a-day ticks toward a goal of 40 for each agent", async () => {
	const { made, pointsByLine } = await fromPreset("reward-yourself", {
		startDate: "2026-08-02",
		endDate: "2026-08-08",
	});
	// 2 august 2026 is a sunday, so the 3rd is the monday
	await posts("2026-08-03", 3, "post-where-fb-wall", "post-for-branding");
	await posts("2026-08-04", 1, "post-where-fb-wall", "post-for-branding");
	await approaches("2026-08-03", 100);
	await approaches("2026-08-04", 20);
	await attends("2026-08-03", "attend-kash-session");
	await attends("2026-08-04", "attend-kash-session");
	await attends("2026-08-05", "attend-business-mastery");
	await attends("2026-08-06", "attend-business-mastery");

	expect(await pointsByLine()).toMatchObject({
		"Post on FB wall, VUL informative branding": 2,
		// monday's 100 pays one and its 10 over carries, so tuesday's 20 makes a 30
		"Approach 30 FB friends": 2,
		// any day counts: the sheet's weekday names the session, which its variant already tells apart
		"KASH session, Mondays": 2,
		"Business mastery, Wednesdays": 2,
	});
	expect((await readChallenge(db, made.id))?.goal).toEqual({ points: 40 });
});

/** a nap import for alex's issued policies to hang off */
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
		coverageTo: "2026-06-30",
		importedBy: "um",
	});
}

const issued = (policyNumber: string, date: string, api: number) =>
	db.insert(napRow).values({
		policyNumber,
		transactionDate: date,
		accountType: "IS",
		agentCode: ALEX,
		agentName: ALEX,
		contractTypeCode: "PHP",
		api,
		ccCredit: 1,
		snapshotId: "snap",
	});

it("scores the kash passport within the first 30 days from coded, its issued square only on a ₱36,000 API case", async () => {
	const { made, pointsByLine } = await fromPreset("kash-passport", {
		startDate: "2026-04-01",
		endDate: "2026-06-30",
	});
	// day one is 2 april, so 1 may is day 30 and 2 may day 31
	await db
		.update(agent)
		.set({ appointmentDate: "2026-04-02" })
		.where(eq(agent.agentCode, ALEX));
	await attends("2026-04-10", "attend-rookie-training-1");
	await attends("2026-05-02", "attend-rookie-training-2");
	await aSnapshot();
	await issued("P1", "2026-04-20", 35_999.99);
	await issued("P2", "2026-05-02", 50_000);

	expect(await pointsByLine()).toMatchObject({
		"Attend rookie training 1": 1,
		"Attend rookie training 2": 0,
		"At least 1 issued case of ₱36,000 API": 0,
	});

	await issued("P3", "2026-05-01", 36_000);
	expect(await pointsByLine()).toMatchObject({
		"At least 1 issued case of ₱36,000 API": 1,
	});

	const composed = await readChallenge(db, made.id);
	expect(composed?.firstDaysFromCoded).toBe(30);
	expect(composed?.goal).toEqual({ points: 10 });
	// four squares under each of the passport's own headings, in its order
	expect(
		composed?.groups.map(({ id, name }) => [
			name,
			composed.rows.filter((row) => row.groupId === id).length,
		]),
	).toEqual([
		["Knowledge", 4],
		["Attitude", 4],
		["Skills", 4],
		["Habits", 4],
	]);
});

/** the id a write answered with, or the test fails naming its refusal */
function idOf(
	result: { ok: true; id: string } | { ok: false; reason: string },
) {
	if (!result.ok) throw new Error(result.reason);
	return result.id;
}

/** a challenge the um composed by hand: a group, two rows, a goal, a prize, a first-days window, alex */
async function anEarlierChallenge() {
	const challengeId = idOf(
		await createChallenge(db, {
			...asUm,
			title: "Doctors in May",
			startDate: "2026-05-01",
			endDate: "2026-05-31",
		}),
	);
	const groupId = idOf(
		await createChallengeGroup(db, { ...asUm, challengeId, name: "Out there" }),
	);
	const rowId = idOf(
		await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: {
				activityTypeId: "post",
				variantIds: ["post-where-myday", "post-for-hiring"],
			},
			pointsEach: 2,
			forEveryN: 3,
			dailyCap: 4,
			totalCap: 20,
			rule: { countDays: true, minApi: null },
		}),
	);
	await setChallengeRowGroup(db, { ...asUm, rowId, groupId });
	await addChallengeRow(db, {
		...asUm,
		challengeId,
		base: { funnelStep: "issued" },
		pointsEach: 50,
		forEveryN: null,
		dailyCap: null,
		totalCap: null,
		rule: { countDays: false, minApi: 5_000_000 },
	});
	await setChallengeGoal(db, {
		...asUm,
		challengeId,
		goal: { points: 600 },
	});
	await setChallengePrize(db, { ...asUm, challengeId, prize: "Dinner" });
	await setChallengeFirstDays(db, { ...asUm, challengeId, days: 90 });
	await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });
	return challengeId;
}

/** a composed challenge as a copy should match it: no ids, no window, no members, no standings */
async function composition(challengeId: string) {
	const found = await readChallenge(db, challengeId);
	if (found === null) throw new Error(`no challenge ${challengeId}`);
	const groupName = new Map(
		found.groups.map((group) => [group.id, group.name]),
	);
	return {
		goal: found.goal,
		prize: found.prize,
		firstDaysFromCoded: found.firstDaysFromCoded,
		groups: found.groups.map((group) => group.name),
		rows: found.rows.map(({ id, groupId, ...row }) => ({
			...row,
			group: groupId === null ? null : groupName.get(groupId),
		})),
	};
}

it("copies an earlier challenge's rows, groups, goal, prize and first days, never its members or dates", async () => {
	const sourceId = await anEarlierChallenge();

	const made = await createChallengeFrom(db, {
		...asUm,
		source: { challengeId: sourceId },
		title: "Doctors in June",
		startDate: "2026-06-01",
		endDate: "2026-06-30",
	});
	if (!made.ok) throw new Error(made.reason);

	expect(made.skipped).toEqual([]);
	expect(await composition(made.id)).toEqual(await composition(sourceId));
	const copy = await readChallenge(db, made.id);
	expect(copy).toMatchObject({
		title: "Doctors in June",
		startDate: "2026-06-01",
		endDate: "2026-06-30",
		members: [],
	});
	expect((await composition(made.id)).rows).toHaveLength(2);
});

it("skips a poster line whose activity the unit deleted, and names it", async () => {
	const [prism] = await db
		.select()
		.from(activityType)
		.where(eq(activityType.id, "prism-pruforce-setup"));
	const variants = await db
		.select()
		.from(activityVariant)
		.where(eq(activityVariant.activityTypeId, "prism-pruforce-setup"));
	onTestFinished(async () => {
		if (prism) await db.insert(activityType).values(prism);
		await db.insert(activityVariant).values(variants);
	});
	expect(
		await deleteActivity(db, {
			...asUm,
			activityTypeId: "prism-pruforce-setup",
		}),
	).toEqual({ ok: true });

	const { posters } = await readPresets(db);
	const kash = posters.find((poster) => poster.id === "kash-passport");
	expect(kash?.rows.filter((row) => row.missing !== null)).toMatchObject([
		{
			name: "Set up PRISM, Pruforce and practice encode own policy",
			missing: "unknown_activity",
		},
	]);

	const made = await createChallengeFrom(db, {
		...asUm,
		source: { preset: "kash-passport" },
		title: "Passport",
		startDate: "2026-04-01",
		endDate: "2026-06-30",
	});
	if (!made.ok) throw new Error(made.reason);
	expect(made.skipped).toEqual([
		{
			name: "Set up PRISM, Pruforce and practice encode own policy",
			reason: "unknown_activity",
		},
	]);
	const rows = (await readChallenge(db, made.id))?.rows ?? [];
	expect(rows).toHaveLength(15);
	expect(rows.map((row) => row.activityTypeId)).not.toContain(
		"prism-pruforce-setup",
	);
});

it("refuses an agent, creating nothing", async () => {
	const sourceId = await anEarlierChallenge();
	const window = {
		title: "Mine",
		startDate: "2026-06-01",
		endDate: "2026-06-30",
	};

	for (const source of [
		{ preset: "running-man" as const },
		{ challengeId: sourceId },
	]) {
		expect(
			await createChallengeFrom(db, { actor: "agent", source, ...window }),
		).toEqual({ ok: false, reason: "agent_seat" });
	}
	expect(await db.select({ id: challenge.id }).from(challenge)).toEqual([
		{ id: sourceId },
	]);
});

it("refuses an earlier challenge no longer held", async () => {
	expect(
		await createChallengeFrom(db, {
			...asUm,
			source: { challengeId: crypto.randomUUID() },
			title: "Gone",
			startDate: "2026-06-01",
			endDate: "2026-06-30",
		}),
	).toEqual({ ok: false, reason: "unknown_challenge" });
	expect(await db.select().from(challenge)).toEqual([]);
});

it("lists every earlier challenge beside the posters, the latest start first, with its row count", async () => {
	const doctors = await anEarlierChallenge();
	const passport = await fromPreset("kash-passport", {
		startDate: "2026-07-01",
		endDate: "2026-07-31",
	});

	expect((await readPresets(db)).earlier).toEqual([
		{
			id: passport.made.id,
			title: "kash-passport",
			startDate: "2026-07-01",
			endDate: "2026-07-31",
			rowCount: 16,
		},
		{
			id: doctors,
			title: "Doctors in May",
			startDate: "2026-05-01",
			endDate: "2026-05-31",
			rowCount: 2,
		},
	]);
});
