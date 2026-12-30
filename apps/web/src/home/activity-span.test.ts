import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	adjustApproaches,
	writeActivities,
} from "@/activity/activity.server";
import { recordUnitEvent } from "@/activity/unit-event.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	client,
	type SeatRole,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { type ActivitySpan, readActivitySpan } from "./activity-span.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const TODAY = "2026-09-16";

/** year to date, as the Sales tab reads it */
const THIS_YEAR = { start: "2026-01-01", end: TODAY };

const ALEX = "70180023";
const MIA = "70106992";
const ENRICO = "70106993";
const KATRINA = "70106994";

beforeEach(async () => {
	await db.batch([
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(client),
		db.delete(user),
		db.delete(agent),
	]);
});

let seq = 0;

async function seedSeat(seat: {
	name: string;
	agentCode: string;
	role?: SeatRole;
	appointmentDate?: string | null;
	terminationDate?: string | null;
	inactiveSince?: string;
}) {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		name: seat.name,
		appointmentDate: seat.appointmentDate ?? "2024-01-01",
		terminationDate: seat.terminationDate ?? null,
		inactiveSince: seat.inactiveSince ?? null,
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `seat${seq}@example.test`,
		role: seat.role ?? "agent",
		status: "active",
		agentCode: seat.agentCode,
	});
}

/**
 * one activity at the record's own write, which takes any date: the screens' open-month rule sits
 * in the callers above it, and a life-to-date span needs days older than that
 */
const seedActivity = (draft: ActivityDraft) =>
	writeActivities(db, [activityWriteFor(draft)]);

/** an approach carries no person at all, so it is the cheapest row to date a span from */
const seedApproach = (agentCode: string, date: string) =>
	seedActivity({
		agentCode,
		date,
		recordedBy: "agent",
		what: { funnelStep: "approached" },
	});

let clients = 0;

/** a client of one agent, with a step logged against them */
async function seedClientStep(
	agentCode: string,
	step: "presented" | "closed" | "submitted",
	date: string,
	helpedBy?: string,
): Promise<string> {
	const id = `client-${++clients}`;
	await db.insert(client).values({ id, agentCode, alias: `Alias ${clients}` });
	await seedActivity({
		agentCode,
		date,
		recordedBy: "client_move",
		what: { funnelStep: step, clientId: id },
		helpedBy,
	});
	return id;
}

const countsFor = (read: ActivitySpan, agentCode: string) =>
	read.rows.find((row) => row.agentCode === agentCode)?.counts;

it("counts each agent's own steps over the span", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedApproach(MIA, "2026-03-02");
	await seedApproach(MIA, "2026-09-11");
	await seedClientStep(ENRICO, "presented", "2026-09-12");
	await seedClientStep(ENRICO, "closed", "2026-09-14");

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.span).toEqual(THIS_YEAR);
	expect(read.unit).toEqual({
		approached: 2,
		presented: 1,
		closed: 1,
		submitted: 0,
	});
	expect(countsFor(read, MIA)).toEqual({
		approached: 2,
		presented: 0,
		closed: 0,
		submitted: 0,
	});
	expect(countsFor(read, ENRICO)).toEqual({
		approached: 0,
		presented: 1,
		closed: 1,
		submitted: 0,
	});
});

it("keeps what a closed seat logged and drops a closed seat that logged nothing", async () => {
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-08",
	});
	await seedSeat({
		name: "PERALTA, KATRINA",
		agentCode: KATRINA,
		terminationDate: "2026-05-01",
	});
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(ENRICO, "2026-09-04");
	await seedClientStep(ENRICO, "presented", "2026-09-05");

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[ENRICO, 2],
		[MIA, 0],
	]);
	expect(read.unit).toEqual({
		approached: 1,
		presented: 1,
		closed: 0,
		submitted: 0,
	});
});

it("moves no agent's figure with a row the unit recorded", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-09-10");
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: "2026-09-01",
			activityTypeId: "attend",
			attendees: [{ agentCode: MIA }, { agentCode: ALEX }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	const read = await readActivitySpan(db, THIS_YEAR);

	// one tick for everybody in the room, and nobody's ranking figure moved
	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[MIA, 1],
		[ALEX, 0],
	]);
	expect(read.unit).toEqual({
		approached: 1,
		presented: 0,
		closed: 0,
		submitted: 0,
	});
});

it("counts a helper's borrowed credit as their activity and as nobody's second presentation", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedClientStep(MIA, "presented", "2026-09-12", ENRICO);

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[ENRICO, 1],
		[MIA, 1],
	]);
	// the client is mia's, so the presentation is mia's column and nobody else's
	expect(countsFor(read, MIA)?.presented).toBe(1);
	expect(countsFor(read, ENRICO)?.presented).toBe(0);
	expect(read.unit.presented).toBe(1);
});

it("counts the current view, so a taken-back approach is no part of any figure", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await adjustApproaches(db, MIA, { date: TODAY, deltas: { plain: 2 } }, TODAY);
	await adjustApproaches(
		db,
		MIA,
		{ date: TODAY, deltas: { plain: -1 } },
		TODAY,
	);

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.unit.approached).toBe(1);
	expect(read.rows[0]?.rankValue).toBe(1);
});

it("reads a window from its first day, whatever the unit logged before it", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedApproach(MIA, "2026-09-09");
	await seedApproach(MIA, "2026-09-10");
	await seedClientStep(ENRICO, "presented", "2026-09-09");
	await seedClientStep(ENRICO, "closed", "2026-09-12");

	const read = await readActivitySpan(db, { start: "2026-09-10", end: TODAY });

	// the window's own first day, not the first one inside it anything was logged on
	expect(read.span).toEqual({ start: "2026-09-10", end: TODAY });
	expect(read.unit).toEqual({
		approached: 1,
		presented: 0,
		closed: 1,
		submitted: 0,
	});
	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[ENRICO, 1],
		[MIA, 1],
	]);
});

it("keeps a closed seat over a window only for what it logged inside it", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-08",
	});
	await seedSeat({
		name: "PERALTA, KATRINA",
		agentCode: KATRINA,
		terminationDate: "2026-09-13",
	});
	await seedApproach(ENRICO, "2026-09-04");
	await seedApproach(KATRINA, "2026-09-12");

	const read = await readActivitySpan(db, { start: "2026-09-10", end: TODAY });

	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[KATRINA, 1],
		[MIA, 0],
	]);
});

it("counts nothing past the span's last day, and holds the field to the seats in force on it", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-14",
	});
	await seedApproach(MIA, "2026-09-12");
	await seedApproach(MIA, "2026-09-15");
	await seedClientStep(MIA, "presented", "2026-09-14");

	const read = await readActivitySpan(db, {
		start: "2026-09-10",
		end: "2026-09-13",
	});

	expect(read.span).toEqual({ start: "2026-09-10", end: "2026-09-13" });
	expect(read.unit).toEqual({
		approached: 1,
		presented: 0,
		closed: 0,
		submitted: 0,
	});
	// enrico left after the span closed: in force over it, so on the table at nothing logged
	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[MIA, 1],
		[ENRICO, 0],
	]);
});

it("counts an inactive agent's own rows only up to the day before the tag", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	// tagged on the 10th; the seat still signs in, so rows on and after it exist
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		inactiveSince: "2026-09-10",
	});
	await seedApproach(ENRICO, "2026-09-09");
	await seedApproach(ENRICO, "2026-09-10");
	await seedClientStep(ENRICO, "presented", "2026-09-12");

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[ENRICO, 1],
		[MIA, 0],
	]);
	expect(read.unit).toEqual({
		approached: 1,
		presented: 0,
		closed: 0,
		submitted: 0,
	});
});

it("credits an inactive helper for a step closed with them before the tag, and not after it", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		inactiveSince: "2026-09-10",
	});
	await seedClientStep(MIA, "closed", "2026-09-09", ENRICO);
	await seedClientStep(MIA, "closed", "2026-09-14", ENRICO);

	const read = await readActivitySpan(db, THIS_YEAR);

	// the closer keeps both steps; the helper's share stops with the tag
	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[MIA, 2],
		[ENRICO, 1],
	]);
	expect(read.unit).toEqual({
		approached: 0,
		presented: 0,
		closed: 2,
		submitted: 0,
	});
});

it("drops an inactive agent who logged only from the tag day on", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		inactiveSince: "2026-09-10",
	});
	await seedApproach(ENRICO, "2026-09-11");
	await seedClientStep(MIA, "presented", "2026-09-12", ENRICO);

	const read = await readActivitySpan(db, THIS_YEAR);

	expect(read.rows.map((row) => [row.agentCode, row.rankValue])).toEqual([
		[MIA, 1],
	]);
	expect(read.unit.approached).toBe(0);
});
