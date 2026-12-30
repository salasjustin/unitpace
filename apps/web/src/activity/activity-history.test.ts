import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { type ApproachPurpose, activity, agent, client } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	correctActivity,
	readActivitiesByIds,
	recordActivity,
} from "./activity.server";
import {
	readActivityHistory,
	readHistoryScreenAs,
} from "./activity-history.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

let codes = 0;

/** a fresh agent code per test, so one test's days never reach another's page */
async function seedAgent() {
	codes += 1;
	const agentCode = `7900${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode });
	return agentCode;
}

const TODAY = "2026-09-18";
const YESTERDAY = "2026-09-17";

/** the row a write answers with; a refusal fails the test rather than being typed around */
function landed<T>(
	result: { ok: true; activity: T } | { ok: false; reason: string },
): T {
	if (!result.ok) throw new Error(`the write was refused: ${result.reason}`);
	return result.activity;
}

/** the row's clock, set so the manila wall time the read words is exact rather than now */
const recordedAt = (activityId: string, isoUtc: string) =>
	db
		.update(activity)
		.set({ recordedAt: new Date(isoUtc) })
		.where(eq(activity.id, activityId));

/** the whole first page, as the route's loader asks for it */
const firstPage = (agentCode: string) =>
	readActivityHistory(db, agentCode, { limit: 30 }, TODAY);

it("lists the days the agent's activities are on", async () => {
	const agentCode = await seedAgent();
	await recordActivity(
		db,
		{
			agentCode,
			date: "2026-09-17",
			what: { activityTypeId: "follow-up" },
			recordedBy: "agent",
		},
		TODAY,
	);

	const page = await firstPage(agentCode);

	expect(page.days.map((day) => day.date)).toEqual(["2026-09-17"]);
	expect(page.nextCursor).toBeNull();
});

it("names an event by its manila time, what happened and who caused it", async () => {
	const agentCode = await seedAgent();
	const post = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-17",
				what: {
					activityTypeId: "post",
					variantIds: ["post-where-fb-wall", "post-for-branding"],
				},
				recordedBy: "agent",
			},
			"2026-09-17",
		),
	);
	await recordedAt(post.id, "2026-09-17T03:40:00Z");

	const [day] = (await firstPage(agentCode)).days;

	expect(day).toEqual({
		date: "2026-09-17",
		events: [
			{
				activityIds: [post.id],
				// manila is eight hours on, and the day the row is on is manila's too
				time: "11:40",
				what: {
					activityTypeId: "post",
					activityName: "Post",
					variantNames: ["FB wall", "branding"],
				},
				cause: { by: "agent" },
				helper: null,
				correctable: true,
				removable: true,
			},
		],
	});
});

it("folds a day's repeats of one event into one line, naming each of them newest first", async () => {
	const agentCode = await seedAgent();
	const approach = async (isoUtc: string, purpose?: ApproachPurpose) => {
		const tap = landed(
			await recordActivity(
				db,
				{
					agentCode,
					date: "2026-09-17",
					what: { funnelStep: "approached", purpose },
					recordedBy: "agent",
				},
				"2026-09-17",
			),
		);
		await recordedAt(tap.id, isoUtc);
		return tap.id;
	};
	const first = await approach("2026-09-17T01:00:00Z");
	const second = await approach("2026-09-17T02:00:00Z");
	const invited = await approach("2026-09-17T03:00:00Z", "invite");

	const [day] = (await firstPage(agentCode)).days;

	// a burst of taps reads as the one thing the agent did, however many rows it wrote
	expect(day?.events).toEqual([
		{
			activityIds: [invited],
			time: "11:00",
			what: {
				funnelStep: "approached",
				purpose: "invite",
				clientAlias: null,
				clientId: null,
			},
			cause: { by: "agent" },
			helper: null,
			correctable: true,
			removable: true,
		},
		{
			activityIds: [second, first],
			time: "10:00",
			what: {
				funnelStep: "approached",
				purpose: null,
				clientAlias: null,
				clientId: null,
			},
			cause: { by: "agent" },
			helper: null,
			correctable: true,
			removable: true,
		},
	]);
});

it("puts a *helped* event on the tagged agent's own History, naming who tagged them", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	await db
		.update(agent)
		.set({ name: "Renato Cruz" })
		.where(eq(agent.agentCode, agentCode));
	const meeting = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-17",
				what: {
					activityTypeId: "practice-meeting",
					variantIds: ["practice-meeting-with-a-senior-agent"],
				},
				recordedBy: "agent",
				helpedBy: helper,
			},
			"2026-09-17",
		),
	);
	await recordedAt(meeting.id, "2026-09-17T00:40:00Z");

	// the helper logged nothing: the credit is derived from the tag on the other agent's row
	const [day] = (await firstPage(helper)).days;

	expect(day?.events).toEqual([
		{
			activityIds: [meeting.id],
			time: "08:40",
			what: {
				activityTypeId: "practice-meeting",
				activityName: "Practice meeting",
				variantNames: ["with a senior agent"],
			},
			cause: { by: "helper", agentCode, name: "Renato Cruz" },
			helper: null,
			// the row is the other agent's, and a borrowed row is nobody else's to touch
			correctable: false,
			removable: false,
		},
	]);
});

it("links a client's move on its owner's History but not on the helper's", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const clientId = crypto.randomUUID();
	await db
		.insert(client)
		.values({ id: clientId, agentCode, alias: "Lola Nena" });
	await recordActivity(
		db,
		{
			agentCode,
			date: "2026-09-17",
			what: { funnelStep: "presented", clientId },
			recordedBy: "client_move",
			helpedBy: helper,
		},
		"2026-09-17",
	);

	const [ownersDay] = (await firstPage(agentCode)).days;
	const [helpersDay] = (await firstPage(helper)).days;

	expect(ownersDay?.events[0]?.what).toMatchObject({
		clientAlias: "Lola Nena",
		clientId,
	});
	// the client is the other agent's: their page is not the helper's to open
	expect(helpersDay?.events[0]?.what).toEqual({
		funnelStep: "presented",
		purpose: null,
		clientAlias: null,
		clientId: null,
	});
});

it("names the helper the agent tagged on their own row", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	await db
		.update(agent)
		.set({ name: "Katrina Uy" })
		.where(eq(agent.agentCode, helper));
	await recordActivity(
		db,
		{
			agentCode,
			date: "2026-09-17",
			what: {
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
			},
			recordedBy: "agent",
			helpedBy: helper,
		},
		"2026-09-17",
	);

	const [day] = (await firstPage(agentCode)).days;

	expect(day?.events[0]).toMatchObject({
		cause: { by: "agent" },
		helper: { agentCode: helper, name: "Katrina Uy" },
	});
});

it("shows a unit event on the agent's day, offering neither a correction nor a removal", async () => {
	const agentCode = await seedAgent();
	const ticked = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-17",
				what: { activityTypeId: "attend", variantIds: ["attend-kash-session"] },
				recordedBy: "unit",
			},
			"2026-09-17",
		),
	);
	await recordedAt(ticked.id, "2026-09-17T00:30:00Z");

	const [day] = (await firstPage(agentCode)).days;

	expect(day?.events).toEqual([
		{
			activityIds: [ticked.id],
			time: "08:30",
			what: {
				activityTypeId: "attend",
				activityName: "Attend",
				variantNames: ["KASH session"],
			},
			cause: { by: "unit" },
			helper: null,
			correctable: false,
			removable: false,
		},
	]);
});

it("names a client's move by the agent's own alias, and offers neither press on one", async () => {
	const agentCode = await seedAgent();
	const clientId = crypto.randomUUID();
	await db
		.insert(client)
		.values({ id: clientId, agentCode, alias: "Dr. Mango" });
	const move = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-17",
				what: { funnelStep: "presented", clientId },
				recordedBy: "client_move",
			},
			"2026-09-17",
		),
	);
	await recordedAt(move.id, "2026-09-17T07:20:00Z");

	const [day] = (await firstPage(agentCode)).days;

	expect(day?.events).toEqual([
		{
			activityIds: [move.id],
			time: "15:20",
			what: {
				funnelStep: "presented",
				purpose: null,
				clientAlias: "Dr. Mango",
				clientId,
			},
			cause: { by: "client_move" },
			helper: null,
			// both halves live on the client's own page: a correction has no way to name the client,
			// and taking a move off here would move that client's step from a screen never naming them
			correctable: false,
			removable: false,
		},
	]);
});

it("carries the client a step is on, so the line can lead to them, and null on a plain approach", async () => {
	const agentCode = await seedAgent();
	const clientId = crypto.randomUUID();
	await db.insert(client).values({ id: clientId, agentCode, alias: "Ate Joy" });
	const log = (
		what: Parameters<typeof recordActivity>[1]["what"],
		recordedBy: "agent" | "client_move",
	) =>
		recordActivity(
			db,
			{ agentCode, date: "2026-09-17", what, recordedBy },
			"2026-09-17",
		);
	await recordedAt(
		landed(await log({ funnelStep: "presented", clientId }, "client_move")).id,
		"2026-09-17T08:00:00Z",
	);
	await recordedAt(
		landed(await log({ funnelStep: "approached" }, "agent")).id,
		"2026-09-17T07:00:00Z",
	);

	const [day] = (await firstPage(agentCode)).days;

	expect(day?.events.map((event) => event.what)).toEqual([
		{
			funnelStep: "presented",
			purpose: null,
			clientAlias: "Ate Joy",
			clientId,
		},
		{
			funnelStep: "approached",
			purpose: null,
			clientAlias: null,
			clientId: null,
		},
	]);
});

/** one of the agent's own activities, on whatever day */
const followUp = (agentCode: string, date: string) =>
	recordActivity(
		db,
		{
			agentCode,
			date,
			what: { activityTypeId: "follow-up" },
			recordedBy: "agent",
		},
		date,
	);

it("shows another agent neither this agent's events nor their aliases", async () => {
	const agentCode = await seedAgent();
	const other = await seedAgent();
	const clientId = crypto.randomUUID();
	await db
		.insert(client)
		.values({ id: clientId, agentCode, alias: "Tito Rey" });
	await recordActivity(
		db,
		{
			agentCode,
			date: YESTERDAY,
			what: { funnelStep: "presented", clientId },
			recordedBy: "client_move",
		},
		YESTERDAY,
	);
	await followUp(other, YESTERDAY);

	const page = await firstPage(other);

	// the other agent's own day, and nothing of the first agent's on it
	expect(
		page.days.flatMap((day) => day.events).map((event) => event.what),
	).toEqual([
		{
			activityTypeId: "follow-up",
			activityName: "Follow-up",
			variantNames: [],
		},
	]);
	expect(JSON.stringify(page)).not.toContain("Tito Rey");
});

it("pages by day, the oldest day shown standing as the cursor onto the next", async () => {
	const agentCode = await seedAgent();
	for (const date of ["2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17"]) {
		await followUp(agentCode, date);
	}

	const first = await readActivityHistory(
		db,
		agentCode,
		{ before: TODAY, limit: 2 },
		TODAY,
	);

	expect(first.days.map((day) => day.date)).toEqual([
		"2026-09-17",
		"2026-09-16",
	]);
	expect(first.nextCursor).toBe("2026-09-16");

	const next = await readActivityHistory(
		db,
		agentCode,
		{ before: first.nextCursor ?? TODAY, limit: 2 },
		TODAY,
	);

	expect(next.days.map((day) => day.date)).toEqual([
		"2026-09-15",
		"2026-09-14",
	]);
	expect(next.nextCursor).toBeNull();
});

it("starts at today, whose events are the agent's to correct as any open day's are", async () => {
	const agentCode = await seedAgent();
	const logged = landed(await followUp(agentCode, TODAY));
	await followUp(agentCode, YESTERDAY);

	const page = await firstPage(agentCode);

	expect(page.days.map((day) => day.date)).toEqual([TODAY, YESTERDAY]);
	expect(page.days[0]?.events).toMatchObject([
		{ activityIds: [logged.id], correctable: true, removable: true },
	]);
});

it("reads the correction in place of what it superseded, the original row still there", async () => {
	const agentCode = await seedAgent();
	const original = landed(await followUp(agentCode, YESTERDAY));
	const corrected = landed(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: original.id,
				date: YESTERDAY,
				what: { activityTypeId: "client-servicing" },
			},
			TODAY,
		),
	);

	const [day] = (await firstPage(agentCode)).days;

	expect(day?.events).toMatchObject([
		{
			activityIds: [corrected.id],
			what: { activityName: "Client servicing" },
		},
	]);
	// superseded rather than erased: the first row is still there, and says what replaced it
	expect(await readActivitiesByIds(db, [original.id])).toMatchObject([
		{ id: original.id, supersededBy: corrected.id },
	]);
});

it("offers neither control on a day the month closed on", async () => {
	const agentCode = await seedAgent();
	await followUp(agentCode, "2026-08-20");

	const page = await firstPage(agentCode);

	expect(page.days).toMatchObject([
		{ date: "2026-08-20", events: [{ correctable: false, removable: false }] },
	]);
});

it("carries no points figure and no total of a day", async () => {
	const agentCode = await seedAgent();
	await recordActivity(
		db,
		{
			agentCode,
			date: YESTERDAY,
			what: { funnelStep: "approached" },
			recordedBy: "agent",
		},
		YESTERDAY,
	);

	const [day] = (await firstPage(agentCode)).days;

	// the requirement is a figure that is absent, which only its absence can state
	expect(Object.keys(day ?? {})).toEqual(["date", "events"]);
	expect(Object.keys(day?.events[0] ?? {}).sort()).toEqual([
		"activityIds",
		"cause",
		"correctable",
		"helper",
		"removable",
		"time",
		"what",
	]);
});

it("answers the whole screen: the page, the day it read, and what a correction may name", async () => {
	const agentCode = await seedAgent();
	await followUp(agentCode, TODAY);

	const screen = await readHistoryScreenAs(
		db,
		{ agentCode },
		{ limit: 30 },
		TODAY,
	);

	expect(screen.today).toBe(TODAY);
	expect(screen.page?.days.map((day) => day.date)).toEqual([TODAY]);
	// held to the list *Log activity* offers: the unit's own activities are no correction's to name
	const offered = screen.loggable
		.flatMap((group) => group.activities)
		.map((activity) => activity.id);
	expect(offered).toContain("follow-up");
	expect(offered).not.toContain("attend");
});

it("answers no page and no correction list at all on a seat carrying no agent code", async () => {
	const screen = await readHistoryScreenAs(
		db,
		{ agentCode: null },
		{ limit: 30 },
		TODAY,
	);

	expect(screen).toEqual({ page: null, today: TODAY, loggable: [] });
});
