import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	writeActivities,
} from "@/activity/activity.server";
import { createDb, type Db } from "@/db/client";
import {
	account,
	activity,
	activityVariantChoice,
	agent,
	challenge,
	challengeMember,
	challengeRow,
	client,
	type SeatRole,
	type SeatStatus,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { moveAgent, readAgentDetail } from "./agent-detail.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

// the detail hangs off the unit-wide tree: each test seeds the whole unit
beforeEach(async () => {
	await db.batch([
		db.delete(challengeMember),
		db.delete(challengeRow),
		db.delete(challenge),
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(client),
		db.delete(account),
		db.delete(user),
		db.delete(agent),
	]);
});

const TODAY = "2026-09-18";

let seq = 0;

interface SeatSeed {
	name: string;
	agentCode: string;
	email?: string;
	reportsTo?: string | null;
	role?: SeatRole;
	status?: SeatStatus;
	appointmentDate?: string | null;
	terminationDate?: string | null;
	createdAt?: Date;
}

async function seedSeat(seat: SeatSeed) {
	seq += 1;
	const seatId = `seat-${seq}`;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		reportsTo: seat.reportsTo ?? null,
		appointmentDate: seat.appointmentDate ?? null,
		terminationDate: seat.terminationDate ?? null,
	});
	await db.insert(user).values({
		id: seatId,
		name: seat.name,
		email: seat.email ?? `seat${seq}@example.test`,
		role: seat.role ?? "agent",
		status: seat.status ?? "active",
		agentCode: seat.agentCode,
		createdAt: seat.createdAt ?? new Date(`${TODAY}T00:00:00Z`),
	});
	return seatId;
}

/** the um heads the unit and is never a row: every test needs one for the top level to mean anything */
const seedUm = (agentCode = "70100000") =>
	seedSeat({ name: "Unit Manager", agentCode, role: "um" });

/** a code as the prism import leaves it: on the roster, with no seat pointed at it */
const seedRosterAgent = (row: {
	name?: string | null;
	agentCode: string;
	reportsTo?: string | null;
	appointmentDate?: string | null;
	terminationDate?: string | null;
}) =>
	db.insert(agent).values({
		agentCode: row.agentCode,
		name: row.name ?? null,
		reportsTo: row.reportsTo ?? null,
		appointmentDate: row.appointmentDate ?? null,
		terminationDate: row.terminationDate ?? null,
	});

const seedAccount = (seatId: string, providerId: string) =>
	db.insert(account).values({
		id: `account-${seatId}-${providerId}`,
		accountId: `${providerId}-id`,
		providerId,
		userId: seatId,
		createdAt: new Date(`${TODAY}T00:00:00Z`),
		updatedAt: new Date(`${TODAY}T00:00:00Z`),
	});

/** one activity at the record's own write, which takes any date, a day still to come included */
const seedActivity = (draft: ActivityDraft) =>
	writeActivities(db, [activityWriteFor(draft)]);

const seedApproach = (agentCode: string, date: string) =>
	seedActivity({
		agentCode,
		date,
		recordedBy: "agent",
		what: { funnelStep: "approached" },
	});

let clients = 0;

/** a client of one agent, with one step logged against them */
async function seedClientStep(
	agentCode: string,
	step: "presented" | "closed" | "submitted",
	date: string,
	details: { alias?: string; referrerAlias?: string; helpedBy?: string } = {},
) {
	const id = `client-${++clients}`;
	await db.insert(client).values({
		id,
		agentCode,
		alias: details.alias ?? `Alias ${clients}`,
		referrerAlias: details.referrerAlias ?? null,
	});
	const write = activityWriteFor({
		agentCode,
		date,
		recordedBy: "client_move",
		what: { funnelStep: step, clientId: id },
		helpedBy: details.helpedBy,
	});
	await writeActivities(db, [write]);
	return { clientId: id, activityId: write.id };
}

/** the seated arm, past the discriminant: a test naming a seat's code is asking for its detail */
async function seatDetail(agentCode: string) {
	const result = await readAgentDetail(db, agentCode, TODAY);
	if (result?.kind !== "seat") {
		throw new Error(
			`${agentCode} read as ${result?.kind ?? "null"}, not a seat`,
		);
	}
	return result;
}

/** the stored edge, read past the tree walk the detail goes through */
const edgeOf = async (agentCode: string) =>
	(
		await db
			.select({ reportsTo: agent.reportsTo })
			.from(agent)
			.where(eq(agent.agentCode, agentCode))
	)[0]?.reportsTo;

it("reads null for a code nothing in the unit carries", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	expect(await readAgentDetail(db, "70100099", TODAY)).toBeNull();
});

it("reads the roster's own line for a code on it that no seat carries", async () => {
	await seedUm();
	await seedRosterAgent({
		name: "Imelda Cruz",
		agentCode: "70100077",
		appointmentDate: "2026-03-02",
	});

	// a roster code has no challenges and no sign-in card: every one of those is a seat's
	expect(await readAgentDetail(db, "70100077", TODAY)).toEqual({
		kind: "no_seat",
		member: expect.objectContaining({
			name: "Imelda Cruz",
			agentCode: "70100077",
			status: "no_seat",
			joined: "2026-03-02",
		}),
		reportsTo: null,
		downline: 0,
	});
});

it("names a seatless agent's upline, seat or roster row alike", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedRosterAgent({
		name: "Imelda",
		agentCode: "70100077",
		reportsTo: "70100002",
	});
	await seedRosterAgent({
		name: "Marites",
		agentCode: "70100078",
		reportsTo: "70100077",
	});

	expect(await readAgentDetail(db, "70100077", TODAY)).toMatchObject({
		kind: "no_seat",
		reportsTo: { agentCode: "70100002", name: "Teresita" },
	});
	expect(await readAgentDetail(db, "70100078", TODAY)).toMatchObject({
		kind: "no_seat",
		reportsTo: { agentCode: "70100077", name: "Imelda" },
	});
});

it("counts every level beneath a code with no seat as its downline", async () => {
	await seedUm();
	await seedRosterAgent({ name: "Imelda", agentCode: "70100077" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100077",
	});
	await seedRosterAgent({
		name: "Marites",
		agentCode: "70100078",
		reportsTo: "70100005",
	});
	await seedRosterAgent({
		name: "Ella Villanueva",
		agentCode: "70100079",
		reportsTo: "70100078",
	});

	expect(await readAgentDetail(db, "70100077", TODAY)).toMatchObject({
		kind: "no_seat",
		downline: 3,
	});
});

it("reads null for a roster code whose termination date has passed", async () => {
	await seedUm();
	await seedRosterAgent({
		name: "Imelda",
		agentCode: "70100077",
		terminationDate: "2026-09-01",
	});

	expect(await readAgentDetail(db, "70100077", TODAY)).toBeNull();
});

it("reads null for a seat whose termination date has passed", async () => {
	await seedUm();
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		terminationDate: "2026-09-01",
	});

	expect(await readAgentDetail(db, "70100008", TODAY)).toBeNull();
});

it("reads null for the um, who heads the unit rather than sitting in it", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	expect(await readAgentDetail(db, "70100000", TODAY)).toBeNull();
});

it("hands the um no client of the agent's, not even an id", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	const { clientId } = await seedClientStep(
		"70100002",
		"closed",
		"2026-09-12",
		{
			alias: "Doc from the gym",
			referrerAlias: "Kuya Ben",
		},
	);

	const detail = await seatDetail("70100002");

	// the whole read, not the one field: no path on this screen reaches a client
	const read = JSON.stringify(detail);
	expect(read).not.toContain("Doc from the gym");
	expect(read).not.toContain("Kuya Ben");
	expect(read).not.toContain(clientId);
});

it("counts every level beneath the agent as the downline", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});
	await seedSeat({ name: "Bea", agentCode: "70100009", reportsTo: "70100005" });
	await seedRosterAgent({
		name: "Ella Villanueva",
		agentCode: "70100011",
		reportsTo: "70100005",
	});

	const detail = await seatDetail("70100002");

	expect(detail.downline).toBe(3);
	expect(detail.member.directs.map((d) => d.name)).toEqual(["Karina"]);
});

it("leaves a delisted agent out of the downline, handing their directs up", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
		status: "closed",
		terminationDate: "2026-09-01",
	});
	await seedSeat({ name: "Bea", agentCode: "70100009", reportsTo: "70100005" });

	const detail = await seatDetail("70100002");

	expect(detail.downline).toBe(1);
	expect(detail.member.directs.map((d) => d.name)).toEqual(["Bea"]);
});

it("names the agent's upline, the um included", async () => {
	await seedUm();
	await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		reportsTo: "70100000",
	});
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	const under = await seatDetail("70100005");
	// the um heads the unit, so this seat draws at the table's top level and still reports to them
	const top = await seatDetail("70100002");

	expect(under.reportsTo).toEqual({ agentCode: "70100002", name: "Teresita" });
	expect(top.reportsTo).toEqual({
		agentCode: "70100000",
		name: "Unit Manager",
	});
});

it("reads no upline for a seat at the top of the unit", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	expect((await seatDetail("70100002")).reportsTo).toBeNull();
});

it("reads an active seat's sign-in from the provider it linked", async () => {
	await seedUm();
	const seatId = await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		email: "teresita@example.test",
	});
	await seedAccount(seatId, "google");

	expect((await seatDetail("70100002")).signIn).toEqual({
		status: "active",
		email: "teresita@example.test",
		signsInWith: "google",
	});
});

// a facebook row survives in any database seeded before facebook was dropped as a method
it("reads a seat linked to a provider it no longer knows as signing in by email", async () => {
	await seedUm();
	const seatId = await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		email: "teresita@example.test",
	});
	await seedAccount(seatId, "facebook");

	expect((await seatDetail("70100002")).signIn).toEqual({
		status: "active",
		email: "teresita@example.test",
		signsInWith: "email",
	});
});

it("reads an active seat with nothing linked as signing in by email", async () => {
	await seedUm();
	await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		email: "teresita@example.test",
	});

	expect((await seatDetail("70100002")).signIn).toEqual({
		status: "active",
		email: "teresita@example.test",
		signsInWith: "email",
	});
});

it("dates an unopened invite by the manila day the seat was made", async () => {
	await seedUm();
	// 00:30 on the 12th in manila; a utc reading would call it the 11th
	await seedSeat({
		name: "Carla",
		agentCode: "70100011",
		email: "chona@example.test",
		status: "invited",
		createdAt: new Date("2026-09-11T16:30:00Z"),
	});

	expect((await seatDetail("70100011")).signIn).toEqual({
		status: "invited",
		email: "chona@example.test",
		invitedOn: "2026-09-12",
		unsent: false,
	});
});

it("reads a seat closed from a date still ahead as closed", async () => {
	await seedUm();
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		email: "nadia@example.test",
		status: "closed",
		terminationDate: "2026-09-30",
	});

	expect((await seatDetail("70100008")).signIn).toEqual({
		status: "closed",
		email: "nadia@example.test",
	});
});

it("moves a seat under another agent", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({ name: "Karina", agentCode: "70100005" });

	const outcome = await moveAgent(db, {
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	expect(outcome).toEqual({
		ok: true,
		agentCode: "70100005",
		reportsTo: "70100002",
	});
	expect(await edgeOf("70100005")).toBe("70100002");
});

it("refuses a seat pointed at itself, leaving the edge alone", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	const outcome = await moveAgent(db, {
		agentCode: "70100005",
		reportsTo: "70100005",
	});

	expect(outcome).toEqual({ ok: false, reason: "self" });
	expect(await edgeOf("70100005")).toBe("70100002");
});

it("refuses an edge that would close a loop", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});
	await seedSeat({ name: "Bea", agentCode: "70100009", reportsTo: "70100005" });

	const outcome = await moveAgent(db, {
		agentCode: "70100002",
		reportsTo: "70100009",
	});

	expect(outcome).toEqual({ ok: false, reason: "cycle" });
	expect(await edgeOf("70100002")).toBeNull();
});

it("refuses a code neither side of the edge knows", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	expect(
		await moveAgent(db, { agentCode: "70100099", reportsTo: "70100002" }),
	).toEqual({ ok: false, reason: "unknown_agent" });
	expect(
		await moveAgent(db, { agentCode: "70100002", reportsTo: "70100099" }),
	).toEqual({ ok: false, reason: "unknown_upline" });
	expect(await edgeOf("70100002")).toBeNull();
});

it("lifts a seat to the top of the unit", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	const outcome = await moveAgent(db, {
		agentCode: "70100005",
		reportsTo: null,
	});

	expect(outcome).toEqual({
		ok: true,
		agentCode: "70100005",
		reportsTo: null,
	});
	expect(await edgeOf("70100005")).toBeNull();
});

/** a challenge paying a point an approach over the window, with these members */
async function seedChallenge(
	id: string,
	window: { start: string; end: string },
	members: string[],
	goalPoints: number | null = null,
) {
	await db.insert(challenge).values({
		id,
		title: `Title ${id}`,
		startDate: window.start,
		endDate: window.end,
		goalPoints,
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

it("places the agent in each running challenge they are in, against its goal where it has one", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({ name: "Bong", agentCode: "70100003" });
	await seedSeat({ name: "Cora", agentCode: "70100004" });
	const field = ["70100002", "70100003", "70100004"];
	await seedChallenge(
		"goal",
		{ start: "2026-09-01", end: "2026-09-30" },
		field,
		2,
	);
	await seedChallenge(
		"open",
		{ start: "2026-09-10", end: "2026-09-20" },
		field,
	);
	await seedChallenge(
		"ended",
		{ start: "2026-08-01", end: "2026-08-31" },
		field,
	);
	for (const [agentCode, count] of [
		["70100002", 2],
		["70100003", 3],
		["70100004", 2],
	] as const) {
		for (let i = 0; i < count; i += 1)
			await seedApproach(agentCode, "2026-09-15");
	}

	const detail = await seatDetail("70100002");

	expect(detail.challenges).toEqual([
		{
			id: "open",
			title: "Title open",
			endsOn: "2026-09-20",
			points: 2,
			place: 2,
			of: 3,
			goal: null,
			met: null,
		},
		{
			id: "goal",
			title: "Title goal",
			endsOn: "2026-09-30",
			points: 2,
			place: 2,
			of: 3,
			goal: 2,
			met: true,
		},
	]);
});

it("reads a goal not yet reached as unmet", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedChallenge(
		"goal",
		{ start: "2026-09-01", end: "2026-09-30" },
		["70100002"],
		5,
	);
	await seedApproach("70100002", "2026-09-15");

	const [line] = (await seatDetail("70100002")).challenges;

	expect(line).toMatchObject({
		points: 1,
		place: 1,
		of: 1,
		goal: 5,
		met: false,
	});
});

it("offers the seat the challenges still to end that they are not in", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({ name: "Bong", agentCode: "70100003" });
	await seedChallenge("in", { start: "2026-09-01", end: "2026-09-30" }, [
		"70100002",
	]);
	await seedChallenge("out", { start: "2026-10-01", end: "2026-10-31" }, [
		"70100003",
	]);

	const detail = await seatDetail("70100002");

	expect(detail.joinable.map(({ id }) => id)).toEqual(["out"]);
});

it("still reads an inactive agent's detail, offering no challenge to join since every add refuses them", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({ name: "Bong", agentCode: "70100003" });
	await seedChallenge("in", { start: "2026-09-01", end: "2026-09-30" }, [
		"70100002",
	]);
	await seedChallenge("out", { start: "2026-10-01", end: "2026-10-31" }, [
		"70100003",
	]);
	await db
		.update(agent)
		.set({ inactiveSince: TODAY })
		.where(eq(agent.agentCode, "70100002"));

	const detail = await seatDetail("70100002");

	expect(detail.member).toMatchObject({
		agentCode: "70100002",
		inactiveSince: TODAY,
	});
	expect(detail.challenges.map(({ id }) => id)).toEqual(["in"]);
	expect(detail.joinable).toEqual([]);
});
