import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { activityType, agent, category } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	type ActivityWhat,
	correctActivity,
	readActivityWindow,
} from "./activity.server";
import {
	correctOwnActivity,
	correctOwnActivityAs,
	readLoggableActivities,
	recordOwnActivity,
	recordOwnActivityAs,
	removeOwnActivityAs,
} from "./log-activity.server";

/**
 * the harness applies every migration and nothing else, so the furnished catalogue is what the
 * picker reads. this file adds to it, which is why it is not catalogue.test.ts's db
 */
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

/** a fresh agent code per test, so one test's days never reach another's window */
async function seedAgent() {
	codes += 1;
	const agentCode = `7600${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode });
	return agentCode;
}

const TODAY = "2026-09-18";
const wholeMonth = { start: "2026-09-01", end: "2026-09-30" };

/** the picker by name alone: the ids are the unit's, and the names are what activities.md sets */
const named = (picker: Awaited<ReturnType<typeof readLoggableActivities>>) =>
	picker.map((group) => ({
		name: group.name,
		activities: group.activities.map((activity) => activity.name),
	}));

it("offers the activities the agent logs themselves, grouped by category", async () => {
	// Attend and Unit GC are Productivity's too, and the um's tick list is the only way either lands
	expect(named(await readLoggableActivities(db))).toEqual([
		{ name: "Advertisement", activities: ["Post", "Booth", "Networking"] },
		{
			name: "Productivity",
			activities: ["Practice meeting", "Follow-up", "Client servicing"],
		},
		{
			name: "Isolated",
			activities: ["PRISM / Pruforce setup", "Prospect list"],
		},
	]);
});

it("carries each activity's variant axes, so Post still asks where and what for", async () => {
	const picker = await readLoggableActivities(db);
	const post = picker
		.flatMap((group) => group.activities)
		.find((activity) => activity.id === "post");

	expect(
		post?.axes.map((axis) => ({
			axis: axis.axis,
			variants: axis.variants.map((variant) => variant.name),
		})),
	).toEqual([
		{
			axis: "where",
			variants: [
				"FB wall",
				"FB story",
				"MyDay",
				"Instagram",
				"hiring groups",
				"other",
			],
		},
		{ axis: "what for", variants: ["branding", "hiring", "gratitude"] },
	]);
});

it("offers a category and an agent activity the unit added, and not a unit one", async () => {
	await db
		.insert(category)
		.values({ id: "coaching", name: "Coaching", sortOrder: 4 });
	await db.insert(activityType).values([
		{
			id: "one-on-one",
			categoryId: "coaching",
			name: "One-on-one",
			recordedBy: "agent",
			sortOrder: 1,
		},
		{
			id: "coaching-clinic",
			categoryId: "coaching",
			name: "Clinic",
			recordedBy: "unit",
			sortOrder: 2,
		},
	]);

	expect(named(await readLoggableActivities(db)).at(-1)).toEqual({
		name: "Coaching",
		activities: ["One-on-one"],
	});
});

it("writes one activity carrying a variant from each axis the activity asks about", async () => {
	const agentCode = await seedAgent();

	const logged = await recordOwnActivity(
		db,
		{
			agentCode,
			date: TODAY,
			activityTypeId: "post",
			variantIds: ["post-where-instagram", "post-for-hiring"],
		},
		TODAY,
	);

	expect(logged).toMatchObject({ ok: true });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
		{
			id: expect.any(String),
			date: TODAY,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: null,
			purpose: null,
			activityTypeId: "post",
			recordedBy: "agent",
			variantIds: ["post-where-instagram", "post-for-hiring"],
			clientId: null,
			helpedBy: null,
			helperCredit: false,
		},
	]);
});

it("refuses an activity the picker does not offer, however the caller names it", async () => {
	const agentCode = await seedAgent();
	const log = (activityTypeId: string) =>
		recordOwnActivity(db, { agentCode, date: TODAY, activityTypeId }, TODAY);

	// the handler is reachable without the sheet, so asking for the unit's own by id is a caller's
	// move rather than a screen's
	expect(await log("attend")).toEqual({
		ok: false,
		reason: "not_an_agent_activity",
	});
	expect(await log("no-such-activity")).toEqual({
		ok: false,
		reason: "not_an_agent_activity",
	});
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("refuses a variant the activity does not offer", async () => {
	const agentCode = await seedAgent();
	const log = (variantIds: string[]) =>
		recordOwnActivity(
			db,
			{ agentCode, date: TODAY, activityTypeId: "post", variantIds },
			TODAY,
		);

	// another activity's variant is the near miss: both ids are real, and the pair is not
	expect(await log(["post-where-instagram", "prospect-list-clients"])).toEqual({
		ok: false,
		reason: "unknown_variant",
	});
	expect(await log(["no-such-variant"])).toEqual({
		ok: false,
		reason: "unknown_variant",
	});
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("takes one choice twice as the one choice it is", async () => {
	const agentCode = await seedAgent();

	const logged = await recordOwnActivity(
		db,
		{
			agentCode,
			date: TODAY,
			activityTypeId: "prospect-list",
			// the sheet cannot send it twice; the endpoint behind it is reachable without it
			variantIds: ["prospect-list-clients", "prospect-list-clients"],
		},
		TODAY,
	);

	// the row the write answers with is the row the table holds
	expect(logged).toMatchObject({
		ok: true,
		activity: { variantIds: ["prospect-list-clients"] },
	});
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.variantIds,
		),
	).toEqual([["prospect-list-clients"]]);
});

it("logs any day inside the open month, and refuses one outside it", async () => {
	const agentCode = await seedAgent();
	const log = (date: string) =>
		recordOwnActivity(
			db,
			{ agentCode, date, activityTypeId: "client-servicing" },
			TODAY,
		);

	// a past day inside the open month is the agent's to log, exactly as it is theirs to correct
	expect(await log("2026-09-01")).toMatchObject({ ok: true });
	expect(await log("2026-08-31")).toEqual({
		ok: false,
		reason: "month_closed",
	});
	expect(await log("2026-09-19")).toEqual({ ok: false, reason: "future_day" });
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.date,
		),
	).toEqual(["2026-09-01"]);
});

it("refuses a seat carrying no agent code, having no day to log against", async () => {
	expect(
		await recordOwnActivityAs(
			db,
			{ agentCode: null },
			{ date: TODAY, activityTypeId: "client-servicing" },
			TODAY,
		),
	).toEqual({ ok: false, reason: "no_agent_code" });
});

/** one practice meeting off the sheet, tagging who helped */
const practiceMeeting = (agentCode: string, helpedBy: string) =>
	recordOwnActivity(
		db,
		{
			agentCode,
			date: TODAY,
			activityTypeId: "practice-meeting",
			variantIds: ["practice-meeting-with-a-senior-agent"],
			helpedBy,
		},
		TODAY,
	);

it("credits the tagged helper's day with the practice meeting the sheet logged", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();

	expect(await practiceMeeting(agentCode, helper)).toMatchObject({ ok: true });

	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([
		{
			id: expect.any(String),
			date: TODAY,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: null,
			purpose: null,
			activityTypeId: "practice-meeting",
			recordedBy: "agent",
			variantIds: ["practice-meeting-with-a-senior-agent"],
			// the helper is told they helped, never on whom
			clientId: null,
			helpedBy: helper,
			helperCredit: true,
		},
	]);
});

it("refuses a helper the unit does not currently hold, however the caller names it", async () => {
	const agentCode = await seedAgent();
	const gone = await seedAgent();
	await db
		.update(agent)
		.set({ terminationDate: "2026-08-31" })
		.where(eq(agent.agentCode, gone));

	// the sheet offers the unit's own seats; the endpoint behind it is reachable without the sheet
	expect(await practiceMeeting(agentCode, "70999999")).toEqual({
		ok: false,
		reason: "unknown_helper",
	});
	// and a code whose service ended is off the team table, so it is off the picker with it
	expect(await practiceMeeting(agentCode, gone)).toEqual({
		ok: false,
		reason: "unknown_helper",
	});
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
	expect(await readActivityWindow(db, "70999999", wholeMonth)).toEqual([]);
});

it("refuses a helper tag on an activity that carries no credit, unit code or not", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const tag = (activityTypeId: string) =>
		recordOwnActivity(
			db,
			{ agentCode, date: TODAY, activityTypeId, helpedBy: helper },
			TODAY,
		);

	// the picker offers all three; only the practice meeting is one somebody can have helped with
	expect(await tag("follow-up")).toEqual({
		ok: false,
		reason: "not_creditable",
	});
	expect(await tag("post")).toEqual({ ok: false, reason: "not_creditable" });
	// nobody helps themselves: the credit would be the agent's own to mint. off this path the
	// refusal is the picker's rather than the shape's, since the list leaves the asking agent out
	expect(await practiceMeeting(agentCode, agentCode)).toEqual({
		ok: false,
		reason: "unknown_helper",
	});
	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
});

it("takes the helper's credit away when the practice meeting is corrected off the day", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const logged = await practiceMeeting(agentCode, helper);
	if (!("activity" in logged)) throw new Error(logged.reason);

	// the correction path the agent's own day already has: the tag left out takes the credit with it
	expect(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: logged.activity.id,
				date: TODAY,
				what: { activityTypeId: "follow-up" },
			},
			TODAY,
		),
	).toMatchObject({ ok: true });

	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
	// the agent's own day keeps the corrected activity; only the credit went
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map((row) => ({
			activityTypeId: row.activityTypeId,
			helpedBy: row.helpedBy,
		})),
	).toEqual([{ activityTypeId: "follow-up", helpedBy: null }]);
});

/** the row a write answers with; a refusal fails the test rather than being typed around */
function landed<T>(
	result: { ok: true; activity: T } | { ok: false; reason: string },
): T {
	if (!result.ok) throw new Error(`the write was refused: ${result.reason}`);
	return result.activity;
}

/** one *Post* on the FB wall, the activity a correction then moves off */
const seedPost = async (agentCode: string) =>
	landed(
		await recordOwnActivity(
			db,
			{
				agentCode,
				date: TODAY,
				activityTypeId: "post",
				variantIds: ["post-where-fb-wall"],
			},
			TODAY,
		),
	);

it("refuses a correction naming what the picker does not offer, and writes nothing", async () => {
	const agentCode = await seedAgent();
	const logged = await seedPost(agentCode);
	const correctTo = (what: ActivityWhat) =>
		correctOwnActivity(
			db,
			{ agentCode, activityId: logged.id, date: TODAY, what },
			TODAY,
		);

	// History's correction is reachable without History, so the unit's own by id is a caller's move
	expect(await correctTo({ activityTypeId: "attend" })).toEqual({
		ok: false,
		reason: "not_an_agent_activity",
	});
	expect(await correctTo({ activityTypeId: "no-such-activity" })).toEqual({
		ok: false,
		reason: "not_an_agent_activity",
	});
	expect(
		await correctTo({
			activityTypeId: "post",
			variantIds: ["prospect-list-clients"],
		}),
	).toEqual({ ok: false, reason: "unknown_variant" });
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.variantIds,
		),
	).toEqual([["post-where-fb-wall"]]);
});

it("refuses a correction tagging a helper the unit does not hold", async () => {
	const agentCode = await seedAgent();
	const logged = await seedPost(agentCode);

	expect(
		await correctOwnActivity(
			db,
			{
				agentCode,
				activityId: logged.id,
				date: TODAY,
				what: {
					activityTypeId: "practice-meeting",
					variantIds: ["practice-meeting-with-a-senior-agent"],
				},
				helpedBy: "70999999",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_helper" });
});

it("corrects one of the seat's own activities, and takes one off", async () => {
	const agentCode = await seedAgent();
	const logged = await seedPost(agentCode);

	expect(
		await correctOwnActivityAs(
			db,
			{ agentCode },
			{
				activityId: logged.id,
				date: TODAY,
				what: { activityTypeId: "follow-up" },
			},
			TODAY,
		),
	).toMatchObject({ ok: true, activity: { activityTypeId: "follow-up" } });

	const [corrected] = await readActivityWindow(db, agentCode, wholeMonth);
	if (corrected === undefined) throw new Error("expected the correction");
	expect(
		await removeOwnActivityAs(
			db,
			{ agentCode },
			{ activityId: corrected.id },
			TODAY,
		),
	).toEqual({ ok: true });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("refuses a seat carrying no agent code both a correction and a removal", async () => {
	const activityId = crypto.randomUUID();

	expect(
		await correctOwnActivityAs(
			db,
			{ agentCode: null },
			{ activityId, date: TODAY, what: { activityTypeId: "follow-up" } },
			TODAY,
		),
	).toEqual({ ok: false, reason: "no_agent_code" });
	expect(
		await removeOwnActivityAs(db, { agentCode: null }, { activityId }, TODAY),
	).toEqual({ ok: false, reason: "no_agent_code" });
});
