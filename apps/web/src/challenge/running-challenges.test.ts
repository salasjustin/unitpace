import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { activityWriteFor, writeActivities } from "@/activity/activity.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	challenge,
	challengeMember,
	challengeRow,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	readJoinableChallenges,
	readRunningChallenges,
} from "./running-challenges.server";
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
const SAM = "70155501";

beforeEach(async () => {
	await db.batch([
		db.delete(challengeMember),
		db.delete(challengeRow),
		db.delete(challenge),
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(user),
		db.delete(agent),
	]);
	await db
		.insert(agent)
		.values([
			{ agentCode: ALEX, name: "Alex Tan" },
			{ agentCode: MIA, name: "Mia Cruz" },
			{ agentCode: SAM },
		]);
});

const TODAY = "2026-04-15";

/** a challenge paying `pointsEach` per approach, over the window, with these members */
async function compose(
	id: string,
	window: { start: string; end: string },
	members: string[],
	pointsEach = 1,
	title = id,
) {
	await db.insert(challenge).values({
		id,
		title,
		startDate: window.start,
		endDate: window.end,
	});
	await db.insert(challengeRow).values({
		id: `${id}-row`,
		challengeId: id,
		funnelStep: "approached",
		pointsEach,
		sortOrder: 0,
	});
	await db
		.insert(challengeMember)
		.values(members.map((agentCode) => ({ challengeId: id, agentCode })));
}

const approaches = (agentCode: string, date: string, count: number) =>
	writeActivities(
		db,
		Array.from({ length: count }, () =>
			activityWriteFor({
				agentCode,
				date,
				recordedBy: "agent",
				what: { funnelStep: "approached" },
			}),
		),
	);

const APRIL = { start: "2026-04-01", end: "2026-04-30" };

it("gives each running challenge the agent is in, scored on its own", async () => {
	await compose("running-man", APRIL, [ALEX, MIA], 2);
	await compose("sprint", APRIL, [ALEX, SAM], 5);
	await approaches(ALEX, "2026-04-06", 3);
	await approaches(MIA, "2026-04-07", 1);
	await approaches(SAM, "2026-04-08", 4);

	const running = await readRunningChallenges(db, ALEX, TODAY);

	expect(running).toEqual([
		{
			id: "running-man",
			title: "running-man",
			startDate: "2026-04-01",
			endDate: "2026-04-30",
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
			members: [
				{ agentCode: MIA, name: "Mia Cruz", points: 2 },
				{ agentCode: ALEX, name: "Alex Tan", points: 6 },
			],
		},
		{
			id: "sprint",
			title: "sprint",
			startDate: "2026-04-01",
			endDate: "2026-04-30",
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
			members: [
				{ agentCode: SAM, name: null, points: 20 },
				{ agentCode: ALEX, name: "Alex Tan", points: 15 },
			],
		},
	]);
});

it("names a seated member by the seat, else the export's spelling", async () => {
	await db.insert(user).values(
		[
			{ code: SAM, name: "Sam Lim" },
			{ code: MIA, name: "Mia dela Cruz" },
		].map(({ code, name }) => ({
			id: `seat-${code}`,
			name,
			email: `${code}@example.test`,
			role: "agent" as const,
			status: "active" as const,
			agentCode: code,
		})),
	);
	await compose("running-man", APRIL, [ALEX, MIA, SAM]);

	const [running] = await readRunningChallenges(db, ALEX, TODAY);

	expect(
		running?.members.map(({ agentCode, name }) => [agentCode, name]),
	).toEqual([
		[MIA, "Mia dela Cruz"],
		[SAM, "Sam Lim"],
		[ALEX, "Alex Tan"],
	]);
});

it("gives an agent in no challenge nothing", async () => {
	await compose("running-man", APRIL, [MIA]);

	expect(await readRunningChallenges(db, ALEX, TODAY)).toEqual([]);
});

it("leaves out a running challenge the agent is not in", async () => {
	await compose("running-man", APRIL, [ALEX]);
	await compose("sprint", APRIL, [MIA, SAM]);

	const running = await readRunningChallenges(db, ALEX, TODAY);

	expect(running.map(({ id }) => id)).toEqual(["running-man"]);
});

it("counts a challenge running from its first day through its last", async () => {
	await compose("starts-tomorrow", { start: "2026-04-16", end: "2026-04-30" }, [
		ALEX,
	]);
	await compose("ended-yesterday", { start: "2026-04-01", end: "2026-04-14" }, [
		ALEX,
	]);
	await compose("starts-today", { start: "2026-04-15", end: "2026-04-30" }, [
		ALEX,
	]);
	await compose("ends-today", { start: "2026-04-01", end: "2026-04-15" }, [
		ALEX,
	]);

	const running = await readRunningChallenges(db, ALEX, TODAY);

	expect(running.map(({ id }) => id)).toEqual(["ends-today", "starts-today"]);
});

it("gives each member the total the scorer reads for them", async () => {
	await compose("running-man", APRIL, [ALEX, MIA, SAM]);
	// 3 points per 4 approaches, at most 3 a day: caps and the carried remainder both bite
	await db.insert(challengeRow).values({
		id: "running-man-capped",
		challengeId: "running-man",
		funnelStep: "approached",
		pointsEach: 3,
		forEveryN: 4,
		dailyCap: 3,
		sortOrder: 1,
	});
	await approaches(ALEX, "2026-04-06", 9);
	await approaches(ALEX, "2026-04-07", 3);
	await approaches(MIA, "2026-04-06", 2);

	const [running] = await readRunningChallenges(db, ALEX, TODAY);
	const score = await scoreChallenge(db, "running-man");

	expect(
		running?.members.map(({ agentCode, points }) => [agentCode, points]),
	).toEqual(score?.members.map(({ agentCode, total }) => [agentCode, total]));
	expect(running?.members.map(({ points }) => points)).toEqual([2, 0, 18]);
});

it("puts the challenge ending soonest first, then by title", async () => {
	await compose(
		"late",
		{ start: "2026-04-01", end: "2026-04-30" },
		[ALEX],
		1,
		"Alpha",
	);
	await compose(
		"soon-b",
		{ start: "2026-04-10", end: "2026-04-20" },
		[ALEX],
		1,
		"Zeta",
	);
	await compose(
		"soon-a",
		{ start: "2026-04-01", end: "2026-04-20" },
		[ALEX],
		1,
		"Zeta",
	);
	await compose(
		"z-soon",
		{ start: "2026-04-14", end: "2026-04-20" },
		[ALEX],
		1,
		"Mid",
	);

	const running = await readRunningChallenges(db, ALEX, TODAY);

	expect(running.map(({ id }) => id)).toEqual([
		"z-soon",
		"soon-a",
		"soon-b",
		"late",
	]);
});

it("offers the running and upcoming challenges the agent is not in, never an ended one", async () => {
	await compose("running", { start: "2026-04-01", end: "2026-04-30" }, [MIA]);
	await compose("upcoming", { start: "2026-05-01", end: "2026-05-31" }, [MIA]);
	await compose("ended", { start: "2026-03-01", end: "2026-04-14" }, [MIA]);
	await compose("joined", { start: "2026-04-01", end: "2026-04-30" }, [ALEX]);

	const joinable = await readJoinableChallenges(db, ALEX, TODAY);

	expect(joinable).toEqual([
		{
			id: "running",
			title: "running",
			startsOn: "2026-04-01",
			endsOn: "2026-04-30",
			upcoming: false,
		},
		{
			id: "upcoming",
			title: "upcoming",
			startsOn: "2026-05-01",
			endsOn: "2026-05-31",
			upcoming: true,
		},
	]);
});

it("offers running challenges soonest to end, then upcoming ones soonest to start", async () => {
	await compose(
		"a-upcoming-later",
		{ start: "2026-06-01", end: "2026-06-10" },
		[MIA],
	);
	await compose("b-running-later", { start: "2026-04-01", end: "2026-05-30" }, [
		MIA,
	]);
	await compose(
		"c-upcoming-sooner",
		{ start: "2026-05-01", end: "2026-07-31" },
		[MIA],
	);
	await compose(
		"d-running-sooner",
		{ start: "2026-04-10", end: "2026-04-20" },
		[MIA],
	);

	const joinable = await readJoinableChallenges(db, ALEX, TODAY);

	expect(joinable.map(({ id }) => id)).toEqual([
		"d-running-sooner",
		"b-running-later",
		"c-upcoming-sooner",
		"a-upcoming-later",
	]);
});
