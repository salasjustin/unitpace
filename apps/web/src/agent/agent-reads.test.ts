import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { adjustApproaches } from "@/activity/activity.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	agent,
	challenge,
	challengeMember,
	challengeRow,
	recruit,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	readActivityScreenAs,
	readAgentAreaAs,
	readHomeAs,
	readMyChallengeAs,
} from "./agent-reads.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const TODAY = "2026-09-21";
const ANA = "71000001";

beforeEach(async () => {
	await db.batch([
		db.delete(challengeMember),
		db.delete(challengeRow),
		db.delete(challenge),
		db.delete(activity),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db
		.insert(agent)
		.values({ agentCode: ANA, name: "CRUZ, ANA", appointmentDate: null });
	await db.insert(user).values({
		id: `seat-${ANA}`,
		name: "CRUZ, ANA",
		email: `${ANA}@example.com`,
		role: "agent",
		status: "active",
		agentCode: ANA,
	});
});

/** a challenge paying a point an approach over the window, with these members */
async function compose(
	id: string,
	window: { start: string; end: string },
	members: string[],
) {
	await db.insert(challenge).values({
		id,
		title: id,
		startDate: window.start,
		endDate: window.end,
	});
	await db.insert(challengeRow).values({
		id: `${id}-row`,
		challengeId: id,
		funnelStep: "approached",
		pointsEach: 1,
		sortOrder: 0,
	});
	await db
		.insert(challengeMember)
		.values(members.map((agentCode) => ({ challengeId: id, agentCode })));
}

const SEPTEMBER = { start: "2026-09-01", end: "2026-09-30" };

it("reads Home's approaches from the activities", async () => {
	await adjustApproaches(
		db,
		ANA,
		{ date: TODAY, deltas: { plain: 1, hire: 2 } },
		TODAY,
	);

	const home = await readHomeAs(db, { agentCode: ANA }, TODAY);

	expect(home.today).toEqual({
		date: TODAY,
		approaches: { plain: 1, sell: 0, hire: 2, invite: 0 },
	});
});

it("carries what Log activity offers, so the sheet opens on the load Home already made", async () => {
	const offered = (await readHomeAs(db, { agentCode: ANA }, TODAY)).loggable
		.flatMap((group) => group.activities)
		.map((activity) => activity.id);

	expect(offered).toContain("post");
	// the unit's own reach the day through the um's tick list, and are nothing home offers to log
	expect(offered).not.toContain("attend");
});

it("carries the unit's occupation list, so the schedule sheet opens on Home's own load", async () => {
	const { occupations } = await readHomeAs(db, { agentCode: ANA }, TODAY);

	// the unit's own order rather than the alphabet: the list is furniture the sweep replaces
	expect(occupations.slice(0, 2)).toEqual([
		{ id: "doctor", name: "doctor" },
		{ id: "nurse", name: "nurse" },
	]);
	expect(occupations).toContainEqual({ id: "ofw", name: "OFW" });
});

it("carries the unit's seats, so the practice meeting's helper picker opens on Home's own load", async () => {
	const UM = "71000002";
	await db
		.insert(agent)
		.values({ agentCode: UM, name: "REYES, JOSEFA", appointmentDate: null });
	await db.insert(user).values({
		id: `seat-${UM}`,
		name: "REYES, JOSEFA",
		email: `${UM}@example.com`,
		role: "um",
		status: "active",
		agentCode: UM,
	});

	const { helpers } = await readHomeAs(db, { agentCode: ANA }, TODAY);

	// the um heads the unit, and the agent asking is no choice of their own
	expect(helpers).toEqual([{ agentCode: UM, name: "REYES, JOSEFA" }]);
});

it("carries every running challenge the agent is in on Activity's own load, soonest to end first", async () => {
	await compose("running-man", SEPTEMBER, [ANA]);
	await compose("sprint", { start: "2026-09-14", end: "2026-09-25" }, [ANA]);

	const { challenges } = await readActivityScreenAs(
		db,
		{ agentCode: ANA },
		TODAY,
	);

	expect(challenges.map(({ id }) => id)).toEqual(["sprint", "running-man"]);
	expect(challenges[0]?.members).toEqual([
		{ agentCode: ANA, name: "CRUZ, ANA", points: 0 },
	]);
});

it("carries no challenge for an agent in none", async () => {
	const BEN = "71000003";
	await db.insert(agent).values({ agentCode: BEN, name: "LIM, BEN" });
	await compose("running-man", SEPTEMBER, [BEN]);

	expect(
		(await readActivityScreenAs(db, { agentCode: ANA }, TODAY)).challenges,
	).toEqual([]);
});

it("carries the first page of the agent's events and their own code beside the challenges", async () => {
	await adjustApproaches(db, ANA, { date: TODAY, deltas: { plain: 2 } }, TODAY);

	const screen = await readActivityScreenAs(db, { agentCode: ANA }, TODAY);

	expect(screen.agentCode).toBe(ANA);
	expect(screen.today).toBe(TODAY);
	expect(screen.page?.days.map(({ date }) => date)).toEqual([TODAY]);
	expect(screen.page?.nextCursor).toBeNull();
	expect(screen.loggable.length).toBeGreaterThan(0);
});

it("gives a seat with no agent code no page and no challenge on Activity", async () => {
	expect(await readActivityScreenAs(db, { agentCode: null }, TODAY)).toEqual({
		agentCode: null,
		page: null,
		today: TODAY,
		loggable: [],
		challenges: [],
	});
});

/** someone who signed up from an agent's link on a manila day, and has since signed in */
async function signedUp(id: string, invitedBy: string, signedUpOn: string) {
	await db.insert(user).values({
		id,
		name: id,
		email: `${id}@example.test`,
		emailVerified: true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id: `recruit-${id}`,
		userId: id,
		invitedBy,
		via: "link",
		signedUpOn,
	});
}

it("leaves the month's recruit count to the Recruits page", async () => {
	await signedUp("liza", ANA, TODAY);

	expect(await readHomeAs(db, { agentCode: ANA }, TODAY)).not.toHaveProperty(
		"recruitsThisMonth",
	);
});

it("gives a seat with no agent code no day and nothing to log", async () => {
	expect(await readHomeAs(db, { agentCode: null }, TODAY)).toEqual({
		today: null,
		loggable: [],
		occupations: [],
		helpers: [],
	});
});

it("reads a seat with no agent code as leading nobody", async () => {
	expect(await readAgentAreaAs(db, { agentCode: null }, TODAY)).toEqual({
		leadsTeam: false,
	});
});

it("opens a running challenge the agent is in, with its whole field", async () => {
	await compose("running-man", SEPTEMBER, [ANA]);
	await compose("sprint", SEPTEMBER, [ANA]);

	const page = await readMyChallengeAs(
		db,
		{ agentCode: ANA },
		"running-man",
		TODAY,
	);

	expect(page).toEqual({
		id: "running-man",
		title: "running-man",
		startDate: "2026-09-01",
		endDate: "2026-09-30",
		goal: null,
		prize: null,
		firstDaysFromCoded: null,
		members: [{ agentCode: ANA, name: "CRUZ, ANA", points: 0 }],
	});
});

it.each([
	["not a member of", "sprint"],
	["not yet started", "upcoming"],
	["already ended", "ended"],
	["unknown", "no-such-challenge"],
])("opens nothing on a challenge the agent is %s", async (_, id) => {
	const BEN = "71000003";
	await db.insert(agent).values({ agentCode: BEN, name: "LIM, BEN" });
	// one the agent is in runs alongside, so the answer is the id's and not the agent's
	await compose("running-man", SEPTEMBER, [ANA]);
	await compose("sprint", SEPTEMBER, [BEN]);
	await compose("upcoming", { start: "2026-09-22", end: "2026-09-30" }, [ANA]);
	await compose("ended", { start: "2026-09-01", end: "2026-09-20" }, [ANA]);

	expect(await readMyChallengeAs(db, { agentCode: ANA }, id, TODAY)).toBeNull();
});

it("opens no challenge for a seat with no agent code", async () => {
	await compose("running-man", SEPTEMBER, [ANA]);

	expect(
		await readMyChallengeAs(db, { agentCode: null }, "running-man", TODAY),
	).toBeNull();
});
