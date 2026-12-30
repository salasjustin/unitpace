import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, type SeatRole, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	correctActivity,
	readActivityWindow,
	recordActivity,
	removeActivity,
	writeActivities,
} from "./activity.server";
import {
	readUnitActivities,
	readUnitAttendees,
	readUnitEvents,
	recordUnitEvent,
	removeUnitEvent,
	removeUnitEventRows,
	type UnitEventDraft,
} from "./unit-event.server";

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

/** a fresh agent code per test, so one event's attendees never reach another's window */
async function seedAgent(name?: string) {
	codes += 1;
	const agentCode = `7500${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode, name });
	return agentCode;
}

/** an agent code a seat carries, which is what puts a name and a role on the team table */
async function seedSeat(seat: { name: string; role?: SeatRole }) {
	const agentCode = await seedAgent(seat.name);
	await db.insert(user).values({
		id: `seat-${agentCode}`,
		name: seat.name,
		email: `${agentCode}@example.test`,
		role: seat.role ?? "agent",
		status: "active",
		agentCode,
	});
	return agentCode;
}

const TODAY = "2026-09-18";
/** a day of its own for the grouped read, so no other test's rows land in its groups */
const EVENT_DAY = "2026-09-12";
/** a day of its own for the two-press flow, so the group read sees that event and no other */
const PRESS_DAY = "2026-09-10";
/** a day of its own for two rooms of one activity, so the split read sees those rooms alone */
const TWO_ROOMS_DAY = "2026-09-11";
/** a day of its own for two rooms sharing one variant set */
const ONE_ROOM_DAY = "2026-09-09";
/** a day of its own for an event logged with no variant */
const BARE_DAY = "2026-09-08";
/** a day of its own for taking one of two rooms off */
const SPLIT_REMOVAL_DAY = "2026-09-07";
/** a day the open month no longer holds, as of `TODAY` */
const CLOSED_DAY = "2026-06-10";
const wholeMonth = { start: "2026-09-01", end: "2026-09-30" };

it("writes one activity per ticked agent, each recorded by the unit", async () => {
	const attendees = [await seedAgent(), await seedAgent(), await seedAgent()];

	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: attendees.map((agentCode) => ({ agentCode })),
		},
		TODAY,
	);

	expect(logged).toMatchObject({ ok: true, activities: expect.any(Array) });
	for (const agentCode of attendees) {
		expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([
			{
				id: expect.any(String),
				date: TODAY,
				recordedAt: expect.any(Date),
				ownedBy: agentCode,
				funnelStep: null,
				purpose: null,
				activityTypeId: "attend",
				recordedBy: "unit",
				variantIds: ["attend-kash-session"],
				clientId: null,
				helpedBy: null,
				helperCredit: false,
			},
		]);
	}
});

it("refuses an agent seat, so an agent never logs the unit's own activity", async () => {
	const agentCode = await seedAgent();

	expect(
		await recordUnitEvent(
			db,
			{
				actor: "agent",
				date: TODAY,
				activityTypeId: "attend",
				variantIds: ["attend-kash-session"],
				attendees: [{ agentCode }],
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "agent_seat" });
	expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
});

it("ticks *shared my learnings* for the attendee who shared and for nobody else", async () => {
	const shared = await seedAgent();
	const quiet = await seedAgent();

	await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-unit-or-branch-meeting"],
			attendees: [
				{ agentCode: shared, variantIds: ["attend-shared-learnings"] },
				{ agentCode: quiet },
			],
		},
		TODAY,
	);

	expect(
		(await readActivityWindow(db, shared, wholeMonth))[0]?.variantIds,
	).toEqual(["attend-unit-or-branch-meeting", "attend-shared-learnings"]);
	expect(
		(await readActivityWindow(db, quiet, wholeMonth))[0]?.variantIds,
	).toEqual(["attend-unit-or-branch-meeting"]);
});

it("carries no inviter and no guest on a career orientation, only who was there", async () => {
	const attendee = await seedAgent();

	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-career-orientation"],
			attendees: [{ agentCode: attendee }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	// the whole of what the event wrote: an attendee, a day, the variant it was, and nobody else
	expect(logged.activities).toEqual([
		{
			id: expect.any(String),
			date: TODAY,
			funnelStep: null,
			purpose: null,
			activityTypeId: "attend",
			recordedBy: "unit",
			variantIds: ["attend-career-orientation"],
			clientId: null,
			helpedBy: null,
			helperCredit: false,
		},
	]);
});

it("refuses an event named after an activity the unit does not record", async () => {
	const attendee = await seedAgent();

	expect(
		await recordUnitEvent(
			db,
			{
				actor: "um",
				date: TODAY,
				activityTypeId: "post",
				attendees: [{ agentCode: attendee }],
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "not_a_unit_activity" });
});

it("lets the um untick an attendee, and refuses the agent whose day it is", async () => {
	const attendee = await seedAgent();
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: [{ agentCode: attendee }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
	const activityId = logged.activities[0]?.id ?? "";

	expect(
		await removeActivity(db, { agentCode: attendee, activityId }, TODAY),
	).toEqual({ ok: false, reason: "unit_activity" });
	expect(
		await removeUnitEvent(
			db,
			{ actor: "agent", agentCode: attendee, activityId },
			TODAY,
		),
	).toEqual({ ok: false, reason: "agent_seat" });
	expect(await readActivityWindow(db, attendee, wholeMonth)).toHaveLength(1);

	expect(
		await removeUnitEvent(
			db,
			{ actor: "um", agentCode: attendee, activityId },
			TODAY,
		),
	).toEqual({ ok: true });
	expect(await readActivityWindow(db, attendee, wholeMonth)).toEqual([]);
});

it("refuses the agent correcting the unit's row on their own day", async () => {
	const attendee = await seedAgent();
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "unit-gc",
			variantIds: ["unit-gc-morning-huddle"],
			attendees: [{ agentCode: attendee }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	expect(
		await correctActivity(
			db,
			{
				agentCode: attendee,
				activityId: logged.activities[0]?.id ?? "",
				date: TODAY,
				what: { activityTypeId: "client-servicing" },
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unit_activity" });
});

it("writes a whole room's rows, past the point where one insert runs out of bound parameters", async () => {
	// d1 binds 100 parameters per statement, which an activity row's columns exhaust well inside a
	// unit's size: the write chunks, and every attendee still gets their row
	const attendees = [];
	for (let i = 0; i < 20; i += 1) attendees.push(await seedAgent());

	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-business-mastery"],
			attendees: attendees.map((agentCode) => ({ agentCode })),
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	expect(logged.activities).toHaveLength(20);
	for (const agentCode of attendees) {
		expect(await readActivityWindow(db, agentCode, wholeMonth)).toHaveLength(1);
	}
});

it("writes one choice row where a variant arrives as both the event's and an attendee's", async () => {
	const shared = await seedAgent();

	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: [{ agentCode: shared, variantIds: ["attend-kash-session"] }],
		},
		TODAY,
	);

	expect(logged).toMatchObject({ ok: true });
	expect(
		(await readActivityWindow(db, shared, wholeMonth))[0]?.variantIds,
	).toEqual(["attend-kash-session"]);
});

it("lets an admin log the unit's event, as the seat rule's map does", async () => {
	const attendee = await seedAgent();

	expect(
		await recordUnitEvent(
			db,
			{
				actor: "admin",
				date: TODAY,
				activityTypeId: "attend",
				attendees: [{ agentCode: attendee }],
			},
			TODAY,
		),
	).toMatchObject({ ok: true });
});

it("refuses a day still to come and a day the month has closed over", async () => {
	const attendee = await seedAgent();
	const event: UnitEventDraft = {
		actor: "um",
		date: TODAY,
		activityTypeId: "attend",
		attendees: [{ agentCode: attendee }],
	};

	expect(
		await recordUnitEvent(db, { ...event, date: "2026-09-19" }, TODAY),
	).toEqual({ ok: false, reason: "future_day" });
	expect(
		await recordUnitEvent(db, { ...event, date: "2026-07-10" }, TODAY),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(await readActivityWindow(db, attendee, wholeMonth)).toEqual([]);
});

it("offers the unit's own activities alone, dropping a category left holding none", async () => {
	// the whole of what the tick list may name: the two Productivity rows the catalogue says the
	// unit records, with Advertisement and Isolated dropped rather than standing as empty headings.
	// a funnel step is no catalogue row, so nothing here can reach one
	expect(
		(await readUnitActivities(db)).map((group) => [
			group.id,
			group.activities.map((offer) => offer.id),
		]),
	).toEqual([["productivity", ["attend", "unit-gc"]]]);
});

it("offers the whole unit as the tick list, the um among them and nobody left out", async () => {
	const um = await seedSeat({ name: "Zita Ocampo", role: "um" });
	const senior = await seedSeat({ name: "Ana Bautista" });
	// a code a prism pull named, which no seat carries yet; it is still someone who was in the room
	const imported = await seedAgent("Mila Reyes");

	const seeded = new Set([um, senior, imported]);
	expect(
		(await readUnitAttendees(db, TODAY)).filter((one) =>
			seeded.has(one.agentCode),
		),
	).toEqual([
		{ agentCode: senior, name: "Ana Bautista" },
		{ agentCode: imported, name: "Mila Reyes" },
		{ agentCode: um, name: "Zita Ocampo" },
	]);
});

it("groups the unit's events by day, type and the room's variants, each tick carrying the row it is", async () => {
	const zoe = await seedAgent("Zoe Alvarez");
	const abel = await seedAgent("Abel Cruz");

	const attend = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: EVENT_DAY,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: [
				{ agentCode: zoe },
				{ agentCode: abel, variantIds: ["attend-shared-learnings"] },
			],
		},
		TODAY,
	);
	const huddle = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: EVENT_DAY,
			activityTypeId: "unit-gc",
			variantIds: ["unit-gc-morning-huddle"],
			attendees: [{ agentCode: zoe }],
		},
		TODAY,
	);
	if (!attend.ok || !huddle.ok) throw new Error("the event was refused");

	expect(
		(await readUnitEvents(db, TODAY)).filter(
			(group) => group.date === EVENT_DAY,
		),
	).toEqual([
		{
			date: EVENT_DAY,
			activityTypeId: "attend",
			activityName: "Attend",
			// *shared my learnings* is abel's own, so it names nothing on the room and splits no one off
			variantNames: ["KASH session"],
			roomVariantIds: ["attend-kash-session"],
			ticks: [
				{
					activityId: attend.activities[1]?.id,
					agentCode: abel,
					name: "Abel Cruz",
					variantIds: ["attend-kash-session", "attend-shared-learnings"],
				},
				{
					activityId: attend.activities[0]?.id,
					agentCode: zoe,
					name: "Zoe Alvarez",
					variantIds: ["attend-kash-session"],
				},
			],
		},
		{
			date: EVENT_DAY,
			activityTypeId: "unit-gc",
			activityName: "Unit GC",
			variantNames: ["morning huddle"],
			roomVariantIds: ["unit-gc-morning-huddle"],
			ticks: [
				{
					activityId: huddle.activities[0]?.id,
					agentCode: zoe,
					name: "Zoe Alvarez",
					variantIds: ["unit-gc-morning-huddle"],
				},
			],
		},
	]);
});

it("reads two events of one type on one day as two groups, each naming its variants", async () => {
	const [kash, orientation] = [await seedAgent(), await seedAgent()];
	for (const [agentCode, variantId] of [
		[kash, "attend-kash-session"],
		[orientation, "attend-career-orientation"],
	] as const) {
		const logged = await recordUnitEvent(
			db,
			{
				actor: "um",
				date: TWO_ROOMS_DAY,
				activityTypeId: "attend",
				variantIds: [variantId],
				attendees: [{ agentCode }],
			},
			TODAY,
		);
		if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
	}

	expect(
		(await readUnitEvents(db, TODAY))
			.filter((group) => group.date === TWO_ROOMS_DAY)
			.map((group) => ({
				variantNames: group.variantNames,
				roomVariantIds: group.roomVariantIds,
				agents: group.ticks.map((tick) => tick.agentCode),
			})),
	).toEqual([
		{
			variantNames: ["KASH session"],
			roomVariantIds: ["attend-kash-session"],
			agents: [kash],
		},
		{
			variantNames: ["career orientation"],
			roomVariantIds: ["attend-career-orientation"],
			agents: [orientation],
		},
	]);
});

it("reads two rooms logged with one variant set as one group holding both rooms", async () => {
	const [first, second] = [await seedAgent(), await seedAgent()];
	for (const agentCode of [first, second]) {
		const logged = await recordUnitEvent(
			db,
			{
				actor: "um",
				date: ONE_ROOM_DAY,
				activityTypeId: "unit-gc",
				variantIds: ["unit-gc-sharing", "unit-gc-quote-thread"],
				attendees: [{ agentCode }],
			},
			TODAY,
		);
		if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
	}

	const groups = (await readUnitEvents(db, TODAY)).filter(
		(group) => group.date === ONE_ROOM_DAY,
	);
	expect(groups.map((group) => group.variantNames)).toEqual([
		["quote thread", "sharing"],
	]);
	expect(groups[0]?.ticks.map((tick) => tick.agentCode).sort()).toEqual(
		[first, second].sort(),
	);
});

it("takes one room's group off and leaves the other room of that type and day", async () => {
	const [rookie, kash] = [await seedAgent(), await seedAgent()];
	for (const [agentCode, variantId] of [
		[rookie, "attend-rookie-training-2"],
		[kash, "attend-kash-session"],
	] as const) {
		const logged = await recordUnitEvent(
			db,
			{
				actor: "um",
				date: SPLIT_REMOVAL_DAY,
				activityTypeId: "attend",
				variantIds: [variantId],
				attendees: [{ agentCode }],
			},
			TODAY,
		);
		if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
	}
	const onTheDay = async () =>
		(await readUnitEvents(db, TODAY)).filter(
			(group) => group.date === SPLIT_REMOVAL_DAY,
		);
	const rookieGroup = (await onTheDay()).find((group) =>
		group.variantNames.includes("rookie training 2"),
	);

	expect(
		await removeUnitEventRows(
			db,
			{
				actor: "um",
				rows: (rookieGroup?.ticks ?? []).map((tick) => ({
					agentCode: tick.agentCode,
					activityId: tick.activityId,
				})),
			},
			TODAY,
		),
	).toEqual({ ok: true });
	expect(await readActivityWindow(db, rookie, wholeMonth)).toEqual([]);
	expect(await readActivityWindow(db, kash, wholeMonth)).toHaveLength(1);
	expect((await onTheDay()).map((group) => group.variantNames)).toEqual([
		["KASH session"],
	]);
});

it("names no variant on an event logged with none", async () => {
	const nobody = await seedAgent();
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: BARE_DAY,
			activityTypeId: "attend",
			attendees: [{ agentCode: nobody }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	expect(
		(await readUnitEvents(db, TODAY))
			.filter((group) => group.date === BARE_DAY)
			.map((group) => group.variantNames),
	).toEqual([[]]);
});

it("reads only the days the open month still holds", async () => {
	const nita = await seedAgent("Nita Reyes");
	// written past `recordUnitEvent`, which refuses a closed month: this is what a june event left
	await writeActivities(db, [
		{
			id: crypto.randomUUID(),
			agentCode: nita,
			date: CLOSED_DAY,
			recordedBy: "unit",
			helpedBy: null,
			funnelStep: null,
			purpose: null,
			activityTypeId: "attend",
			clientId: null,
			variantIds: ["attend-kash-session"],
			supersedesId: null,
			removal: false,
		},
	]);

	expect(
		await readActivityWindow(db, nita, { start: CLOSED_DAY, end: CLOSED_DAY }),
	).toHaveLength(1);
	expect(
		(await readUnitEvents(db, TODAY)).some(
			(group) => group.date === CLOSED_DAY,
		),
	).toBe(false);
});

/** one event's rows as the screen names them for a removal: what its group listed */
async function seedRoom(date = TODAY) {
	const room = [await seedAgent(), await seedAgent()];
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date,
			activityTypeId: "attend",
			variantIds: ["attend-rookie-training-1"],
			attendees: room.map((agentCode) => ({ agentCode })),
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
	return {
		room,
		rows: room.map((agentCode, at) => ({
			agentCode,
			activityId: logged.activities[at]?.id ?? "",
		})),
	};
}

it("supersedes every row a group names, in one batch", async () => {
	const { room, rows } = await seedRoom();

	expect(await removeUnitEventRows(db, { actor: "um", rows }, TODAY)).toEqual({
		ok: true,
	});
	for (const agentCode of room) {
		expect(await readActivityWindow(db, agentCode, wholeMonth)).toEqual([]);
	}
});

it("refuses an agent seat, so no agent takes the unit's rows off their own day", async () => {
	const { room, rows } = await seedRoom();

	expect(
		await removeUnitEventRows(db, { actor: "agent", rows }, TODAY),
	).toEqual({ ok: false, reason: "agent_seat" });
	for (const agentCode of room) {
		expect(await readActivityWindow(db, agentCode, wholeMonth)).toHaveLength(1);
	}
});

it("refuses the whole list, writing nothing, when a row is not the unit's", async () => {
	const { room, rows } = await seedRoom();
	const [first = "", second = ""] = room;
	const own = await recordActivity(
		db,
		{
			agentCode: first,
			date: TODAY,
			what: { activityTypeId: "follow-up" },
			recordedBy: "agent",
		},
		TODAY,
	);
	if (!own.ok) throw new Error(`the activity was refused: ${own.reason}`);

	// a row the agent logged themselves, which no unit event ever put on their day
	expect(
		await removeUnitEventRows(
			db,
			{
				actor: "um",
				rows: [...rows, { agentCode: first, activityId: own.activity.id }],
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
	// and the unit's own row named against the wrong agent's day
	expect(
		await removeUnitEventRows(
			db,
			{
				actor: "um",
				rows: [{ agentCode: second, activityId: rows[0]?.activityId ?? "" }],
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });

	expect(await readActivityWindow(db, first, wholeMonth)).toHaveLength(2);
	expect(await readActivityWindow(db, second, wholeMonth)).toHaveLength(1);
});

it("refuses a list holding a row already taken off, then takes what the re-read lists", async () => {
	const { room, rows } = await seedRoom(PRESS_DAY);
	const [first = "", second = ""] = room;

	expect(
		await removeUnitEvent(
			db,
			{ actor: "um", agentCode: first, activityId: rows[0]?.activityId ?? "" },
			TODAY,
		),
	).toEqual({ ok: true });
	// the list the screen built before that untick still names the row it took
	expect(await removeUnitEventRows(db, { actor: "um", rows }, TODAY)).toEqual({
		ok: false,
		reason: "already_superseded",
	});

	const group = (await readUnitEvents(db, TODAY)).find(
		(one) => one.date === PRESS_DAY,
	);
	// nothing was written, so the group still holds the agent the first press left alone
	expect(group?.ticks.map((tick) => tick.agentCode)).toEqual([second]);
	expect(
		await removeUnitEventRows(
			db,
			{
				actor: "um",
				rows: (group?.ticks ?? []).map((tick) => ({
					agentCode: tick.agentCode,
					activityId: tick.activityId,
				})),
			},
			TODAY,
		),
	).toEqual({ ok: true });
	expect(await readActivityWindow(db, second, wholeMonth)).toEqual([]);
});

it("refuses a list reaching a day the month has closed over", async () => {
	const stale = await seedAgent();
	const activityId = crypto.randomUUID();
	// written past `recordUnitEvent`, which refuses a closed month at the other end
	await writeActivities(db, [
		{
			id: activityId,
			agentCode: stale,
			date: CLOSED_DAY,
			recordedBy: "unit",
			helpedBy: null,
			funnelStep: null,
			purpose: null,
			activityTypeId: "attend",
			clientId: null,
			variantIds: [],
			supersedesId: null,
			removal: false,
		},
	]);

	expect(
		await removeUnitEventRows(
			db,
			{ actor: "um", rows: [{ agentCode: stale, activityId }] },
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(
		await readActivityWindow(db, stale, { start: CLOSED_DAY, end: CLOSED_DAY }),
	).toHaveLength(1);
});
