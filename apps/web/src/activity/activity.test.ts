import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { activity, agent } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	type ActivityWhat,
	adjustApproaches,
	adjustApproachesAs,
	correctActivity,
	readActivityWindow,
	readApproachTally,
	recordActivity,
	removeActivity,
} from "./activity.server";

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
	const agentCode = `7300${String(codes).padStart(4, "0")}`;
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

const wholeMonth = { start: "2026-09-01", end: "2026-09-30" };

it("records an activity with the variants it was logged with, and reads it back over a window", async () => {
	const agentCode = await seedAgent();

	const recorded = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: {
					activityTypeId: "post",
					variantIds: ["post-where-fb-wall", "post-for-branding"],
				},
				recordedBy: "agent",
			},
			TODAY,
		),
	);

	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
		{
			id: recorded.id,
			date: TODAY,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: null,
			purpose: null,
			activityTypeId: "post",
			recordedBy: "agent",
			variantIds: ["post-where-fb-wall", "post-for-branding"],
			clientId: null,
			helpedBy: null,
			helperCredit: false,
		},
	]);
});

it("reads an activity's variants in the catalogue's order, whatever order they were logged in", async () => {
	const agentCode = await seedAgent();
	await recordActivity(
		db,
		{
			agentCode,
			date: TODAY,
			what: {
				activityTypeId: "post",
				variantIds: ["post-for-gratitude", "post-where-myday"],
			},
			recordedBy: "agent",
		},
		TODAY,
	);

	const [read] = await readActivityWindow(db, agentCode, wholeMonth);

	expect(read?.variantIds).toEqual(["post-where-myday", "post-for-gratitude"]);
});

it("records a funnel step, which carries no variant", async () => {
	const agentCode = await seedAgent();

	await recordActivity(
		db,
		{
			agentCode,
			date: TODAY,
			what: { funnelStep: "approached" },
			recordedBy: "agent",
		},
		TODAY,
	);

	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
		{
			id: expect.any(String),
			date: TODAY,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: "approached",
			purpose: null,
			activityTypeId: null,
			recordedBy: "agent",
			variantIds: [],
			clientId: null,
			helpedBy: null,
			helperCredit: false,
		},
	]);
});

it("logs a past day inside the open month, as the agent may correct one", async () => {
	const agentCode = await seedAgent();

	const recorded = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-02",
				what: { activityTypeId: "client-servicing" },
				recordedBy: "agent",
			},
			TODAY,
		),
	);

	expect(recorded.date).toBe("2026-09-02");
});

it("refuses a day outside the open month, and writes nothing", async () => {
	const agentCode = await seedAgent();
	const closedDay = "2026-08-31";

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: closedDay,
				what: { activityTypeId: "client-servicing" },
				recordedBy: "agent",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(
		await readActivityWindow(db, agentCode, {
			start: "2026-08-01",
			end: closedDay,
		}),
	).toEqual([]);
});

it("refuses a day still to come", async () => {
	const agentCode = await seedAgent();

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: "2026-09-19",
				what: { activityTypeId: "client-servicing" },
				recordedBy: "agent",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "future_day" });
});

/** an activity to correct or remove: *Post* on the FB wall, for branding */
async function seedPost(agentCode: string, date = TODAY) {
	return landed(
		await recordActivity(
			db,
			{
				agentCode,
				date,
				what: {
					activityTypeId: "post",
					variantIds: ["post-where-fb-wall", "post-for-branding"],
				},
				recordedBy: "agent",
			},
			date,
		),
	);
}

const rowsWithId = (activityId: string) =>
	db
		.select({ id: activity.id })
		.from(activity)
		.where(eq(activity.id, activityId));

it("supersedes the original on a correction, leaving the original row in place", async () => {
	const agentCode = await seedAgent();
	const original = await seedPost(agentCode);

	const corrected = landed(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: original.id,
				date: "2026-09-17",
				what: { activityTypeId: "post", variantIds: ["post-where-fb-story"] },
			},
			TODAY,
		),
	);

	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
		{
			id: corrected.id,
			date: "2026-09-17",
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: null,
			purpose: null,
			activityTypeId: "post",
			recordedBy: "agent",
			variantIds: ["post-where-fb-story"],
			clientId: null,
			helpedBy: null,
			helperCredit: false,
		},
	]);
	expect(await rowsWithId(original.id)).toEqual([{ id: original.id }]);
});

it("refuses a second correction of the same row, so the chain cannot fork", async () => {
	const agentCode = await seedAgent();
	const original = await seedPost(agentCode);
	const correction = {
		agentCode,
		activityId: original.id,
		date: TODAY,
		what: { activityTypeId: "client-servicing" } as const,
	};
	await correctActivity(db, correction, TODAY);

	expect(await correctActivity(db, correction, TODAY)).toEqual({
		ok: false,
		reason: "already_superseded",
	});
});

it("refuses a correction of another agent's activity without saying it exists", async () => {
	const owner = await seedAgent();
	const other = await seedAgent();
	const original = await seedPost(owner);

	expect(
		await correctActivity(
			db,
			{
				agentCode: other,
				activityId: original.id,
				date: TODAY,
				what: { activityTypeId: "client-servicing" },
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
	expect(
		await removeActivity(
			db,
			{ agentCode: other, activityId: original.id },
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
});

it("refuses a correction whose day is outside the open month, at either end", async () => {
	const agentCode = await seedAgent();
	const thisMonth = await seedPost(agentCode);
	// logged while august was still open, and corrected once september's 5th had passed
	const lastMonth = await seedPost(agentCode, "2026-08-20");

	expect(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: thisMonth.id,
				date: "2026-08-31",
				what: { activityTypeId: "client-servicing" },
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: lastMonth.id,
				date: TODAY,
				what: { activityTypeId: "client-servicing" },
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
});

it("removes an activity from the current view, leaving the original row in place", async () => {
	const agentCode = await seedAgent();
	const original = await seedPost(agentCode);

	expect(
		await removeActivity(db, { agentCode, activityId: original.id }, TODAY),
	).toEqual({ ok: true });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
	expect(await rowsWithId(original.id)).toEqual([{ id: original.id }]);
});

it("refuses a second removal of the same activity", async () => {
	const agentCode = await seedAgent();
	const original = await seedPost(agentCode);
	await removeActivity(db, { agentCode, activityId: original.id }, TODAY);

	expect(
		await removeActivity(db, { agentCode, activityId: original.id }, TODAY),
	).toEqual({ ok: false, reason: "already_superseded" });
});

it("refuses a row that is neither a funnel step nor one of the unit's activities, or both at once", async () => {
	const agentCode = await seedAgent();
	const row = {
		agentCode,
		activityDate: TODAY,
		recordedBy: "agent",
	} as const;

	await expect(
		db.insert(activity).values({ ...row, id: crypto.randomUUID() }),
	).rejects.toThrow();
	await expect(
		db.insert(activity).values({
			...row,
			id: crypto.randomUUID(),
			funnelStep: "approached",
			activityTypeId: "post",
		}),
	).rejects.toThrow();
});

/** a practice meeting on a helper's day: the credit the tag mints, and nothing else mints it */
const practiceMeeting = (agentCode: string, helpedBy: string) =>
	recordActivity(
		db,
		{
			agentCode,
			date: TODAY,
			what: {
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
			},
			recordedBy: "agent",
			helpedBy,
		},
		TODAY,
	);

it("puts a *helped* activity on the tagged agent's day, derived from the tag", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();

	const tagged = landed(await practiceMeeting(agentCode, helper));

	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([
		{
			id: tagged.id,
			date: TODAY,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			funnelStep: null,
			purpose: null,
			activityTypeId: "practice-meeting",
			recordedBy: "agent",
			variantIds: ["practice-meeting-with-a-senior-agent"],
			clientId: null,
			helpedBy: helper,
			helperCredit: true,
		},
	]);
	// and the tagger's own row is theirs, not credit
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
		{
			...tagged,
			recordedAt: expect.any(Date),
			ownedBy: agentCode,
			helperCredit: false,
		},
	]);
});

it("takes the credit away when the tag comes off the row", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const tagged = landed(await practiceMeeting(agentCode, helper));

	await correctActivity(
		db,
		{
			agentCode,
			activityId: tagged.id,
			date: TODAY,
			what: { activityTypeId: "practice-meeting" },
		},
		TODAY,
	);

	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
});

it("takes the credit away when the activity it hangs off is removed", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const tagged = landed(await practiceMeeting(agentCode, helper));

	await removeActivity(db, { agentCode, activityId: tagged.id }, TODAY);

	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
});

it("mints no credit off anything but a presentation or a practice meeting, the agent's own code included", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { activityTypeId: "post", variantIds: ["post-where-fb-wall"] },
				recordedBy: "agent",
				helpedBy: helper,
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "not_creditable" });
	expect(await practiceMeeting(agentCode, agentCode)).toEqual({
		ok: false,
		reason: "not_creditable",
	});
	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
});

it("mints no credit off a practice meeting with the um, or one naming no variant: only a senior agent helps", async () => {
	const agentCode = await seedAgent();
	const helper = await seedAgent();
	const meeting = (variantIds: string[]) =>
		recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { activityTypeId: "practice-meeting", variantIds },
				recordedBy: "agent",
				helpedBy: helper,
			},
			TODAY,
		);

	expect(await meeting(["practice-meeting-with-the-um"])).toEqual({
		ok: false,
		reason: "not_creditable",
	});
	expect(await meeting([])).toEqual({ ok: false, reason: "not_creditable" });
	expect(await readActivityWindow(db, helper, wholeMonth)).toEqual([]);
});

it("pairs a client's funnel step with its client, and leaves an approach carrying none", async () => {
	const agentCode = await seedAgent();

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { funnelStep: "presented" },
				recordedBy: "client_move",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "client_pairing" });
	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { funnelStep: "approached", clientId: crypto.randomUUID() },
				recordedBy: "agent",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "client_pairing" });
});

it("refuses an agent logging an activity the unit records, however the call says it was recorded", async () => {
	const agentCode = await seedAgent();

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { activityTypeId: "attend", variantIds: ["attend-kash-session"] },
				recordedBy: "agent",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unit_activity" });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("refuses a correction naming an activity the unit records, and writes nothing", async () => {
	const agentCode = await seedAgent();
	const original = await seedPost(agentCode);

	// the one row an agent could otherwise mint for themselves: attendance nobody ticked them for
	expect(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: original.id,
				date: TODAY,
				what: { activityTypeId: "attend", variantIds: ["attend-kash-session"] },
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unit_activity" });
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.activityTypeId,
		),
	).toEqual(["post"]);
});

it("refuses the agent both a correction and a removal of a row the unit recorded", async () => {
	const agentCode = await seedAgent();
	const ticked = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { activityTypeId: "attend", variantIds: ["attend-kash-session"] },
				recordedBy: "unit",
			},
			TODAY,
		),
	);
	const reach = { agentCode, activityId: ticked.id };

	expect(
		await correctActivity(
			db,
			{ ...reach, date: TODAY, what: { activityTypeId: "follow-up" } },
			TODAY,
		),
	).toEqual({ ok: false, reason: "unit_activity" });
	expect(await removeActivity(db, reach, TODAY)).toEqual({
		ok: false,
		reason: "unit_activity",
	});
	// the row stays on their day, which is the whole point of the unit recording it
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.activityTypeId,
		),
	).toEqual(["attend"]);
});

it("refuses a removal on a day the month closed on", async () => {
	const agentCode = await seedAgent();
	const closed = await seedPost(agentCode, "2026-08-20");

	expect(
		await removeActivity(db, { agentCode, activityId: closed.id }, TODAY),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(await rowsWithId(closed.id)).toEqual([{ id: closed.id }]);
});

it("carries the purpose the approach was made for, and leaves a plain approach none", async () => {
	const agentCode = await seedAgent();

	const tagged = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { funnelStep: "approached", purpose: "hire" },
				recordedBy: "agent",
			},
			TODAY,
		),
	);
	const plain = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { funnelStep: "approached" },
				recordedBy: "agent",
			},
			TODAY,
		),
	);

	expect(tagged.purpose).toBe("hire");
	expect(plain.purpose).toBeNull();
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.purpose,
		),
	).toEqual(["hire", null]);
});

it("refuses a purpose on any step but an approach, and writes nothing", async () => {
	const agentCode = await seedAgent();

	expect(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: {
					funnelStep: "presented",
					clientId: crypto.randomUUID(),
					purpose: "sell",
				},
				recordedBy: "client_move",
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "purpose_needs_approach" });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("takes a purpose off an approach on a correction, and puts one on", async () => {
	const agentCode = await seedAgent();
	const original = landed(
		await recordActivity(
			db,
			{
				agentCode,
				date: TODAY,
				what: { funnelStep: "approached", purpose: "sell" },
				recordedBy: "agent",
			},
			TODAY,
		),
	);

	const plain = landed(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: original.id,
				date: TODAY,
				what: { funnelStep: "approached" },
			},
			TODAY,
		),
	);
	const invite = landed(
		await correctActivity(
			db,
			{
				agentCode,
				activityId: plain.id,
				date: TODAY,
				what: { funnelStep: "approached", purpose: "invite" },
			},
			TODAY,
		),
	);

	expect(plain.purpose).toBeNull();
	expect(invite.purpose).toBe("invite");
	expect(
		(await readActivityWindow(db, agentCode, wholeMonth)).map(
			(row) => row.purpose,
		),
	).toEqual(["invite"]);
});

it("counts a day's approaches under the purpose each was made for", async () => {
	const agentCode = await seedAgent();
	const approach = async (date: string, what: ActivityWhat) =>
		landed(
			await recordActivity(
				db,
				{ agentCode, date, what, recordedBy: "agent" },
				TODAY,
			),
		);

	await approach(TODAY, { funnelStep: "approached" });
	await approach(TODAY, { funnelStep: "approached", purpose: "sell" });
	await approach(TODAY, { funnelStep: "approached", purpose: "sell" });
	// neither another day's approach nor another activity is part of the day's count
	await approach(YESTERDAY, { funnelStep: "approached", purpose: "hire" });
	await approach(TODAY, { activityTypeId: "post" });

	expect(await readApproachTally(db, agentCode, TODAY)).toEqual({
		plain: 1,
		sell: 2,
		hire: 0,
		invite: 0,
	});
});

it("writes one approach per tap of a burst, tagged with the button pressed", async () => {
	const agentCode = await seedAgent();

	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: TODAY, deltas: { plain: 2, invite: 1 } },
			TODAY,
		),
	).toEqual({
		ok: true,
		approaches: { plain: 2, sell: 0, hire: 0, invite: 1 },
	});

	const written = await readActivityWindow(db, agentCode, wholeMonth);
	// sorted: rows of one batch share a timestamp, so the window's order between them is arbitrary
	expect(
		written
			.map((row) => [row.funnelStep, row.purpose, row.recordedBy, row.clientId])
			.sort((a, b) => {
				const sa = String(a);
				const sb = String(b);
				return sa < sb ? -1 : sa > sb ? 1 : 0;
			}),
	).toEqual([
		["approached", null, "agent", null],
		["approached", null, "agent", null],
		["approached", "invite", "agent", null],
	]);
});

it("takes approaches of one kind back out, and only as many as are there", async () => {
	const agentCode = await seedAgent();
	await adjustApproaches(
		db,
		agentCode,
		{ date: TODAY, deltas: { plain: 1, sell: 2 } },
		TODAY,
	);

	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: TODAY, deltas: { sell: -1, hire: -3 } },
			TODAY,
		),
	).toEqual({
		ok: true,
		approaches: { plain: 1, sell: 1, hire: 0, invite: 0 },
	});
	expect(await readApproachTally(db, agentCode, TODAY)).toEqual({
		plain: 1,
		sell: 1,
		hire: 0,
		invite: 0,
	});
});

it("counts a burst that nets to nothing without writing a row", async () => {
	const agentCode = await seedAgent();

	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: TODAY, deltas: { plain: 0 } },
			TODAY,
		),
	).toEqual({
		ok: true,
		approaches: { plain: 0, sell: 0, hire: 0, invite: 0 },
	});
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("refuses a day still to come and a day the month closed on, and writes nothing", async () => {
	const agentCode = await seedAgent();

	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: "2026-09-19", deltas: { plain: 1 } },
			TODAY,
		),
	).toEqual({ ok: false, reason: "future_day" });
	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: "2026-08-31", deltas: { plain: 1 } },
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(
		await readActivityWindow(db, agentCode, {
			start: "2026-08-01",
			end: "2026-09-30",
		}),
	).toEqual([]);
});

it("counts nothing for a seat carrying no agent code", async () => {
	expect(
		await adjustApproachesAs(
			db,
			{ agentCode: null },
			{ date: TODAY, deltas: { plain: 1 } },
			TODAY,
		),
	).toEqual({ ok: false, reason: "no_agent_code" });
});

/** the day's ceiling, across every kind: a hold-to-repeat that ran away is not a day's work */
const A_FULL_DAY = 999;

it("fills the day at its ceiling and refuses the burst that would cross it", async () => {
	const agentCode = await seedAgent();
	const upTo = async (kind: "plain" | "sell", step: number) =>
		adjustApproaches(
			db,
			agentCode,
			{ date: TODAY, deltas: { [kind]: step } },
			TODAY,
		);

	await upTo("plain", A_FULL_DAY - 1);

	expect(await upTo("sell", 1)).toEqual({
		ok: true,
		approaches: { plain: A_FULL_DAY - 1, sell: 1, hire: 0, invite: 0 },
	});
	// the ceiling counts every kind together, and a burst that crosses it is refused whole
	expect(await upTo("plain", 2)).toEqual({ ok: false, reason: "day_full" });
	expect(await readApproachTally(db, agentCode, TODAY)).toEqual({
		plain: A_FULL_DAY - 1,
		sell: 1,
		hire: 0,
		invite: 0,
	});
});

it("takes approaches back out on a day already past its ceiling", async () => {
	const agentCode = await seedAgent();
	await adjustApproaches(
		db,
		agentCode,
		{ date: TODAY, deltas: { plain: A_FULL_DAY } },
		TODAY,
	);
	// past the ceiling by two: the day the counter cannot add to, logging approaches elsewhere can.
	// far enough past that the take-back below still leaves the day over the line
	for (const _ of [1, 2])
		landed(
			await recordActivity(
				db,
				{
					agentCode,
					date: TODAY,
					what: { funnelStep: "approached" },
					recordedBy: "agent",
				},
				TODAY,
			),
		);

	expect(
		await adjustApproaches(
			db,
			agentCode,
			{ date: TODAY, deltas: { plain: -1 } },
			TODAY,
		),
	).toEqual({
		ok: true,
		approaches: { plain: A_FULL_DAY + 1, sell: 0, hire: 0, invite: 0 },
	});
});
