import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, persistencyEntry, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	countPersistencyMissing,
	pickableMonths,
	readPersistencyMonth,
	savePersistencyMonth,
} from "./persistency.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const ADMIN = "seat-admin";
const ALEX = "70180023";
const KARINA = "70106990";

const AUGUST = "2026-08";

// entries point at agents and at the seat that typed them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(persistencyEntry),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(user).values({
		id: ADMIN,
		name: "REYES, MARIA",
		email: "admin@example.com",
		role: "admin",
		status: "active",
	});
	await db.insert(agent).values([
		{ agentCode: ALEX, name: "SANDOVAL, ALEX", appointmentDate: "2024-01-15" },
		{
			agentCode: KARINA,
			name: "VILLAMOR, KARINA",
			appointmentDate: "2025-06-01",
		},
	]);
});

it("lists every agent in force for the month, blank where nothing is entered", async () => {
	expect(await readPersistencyMonth(db, AUGUST)).toEqual({
		month: AUGUST,
		entries: [
			{ agentCode: ALEX, name: "SANDOVAL, ALEX", rate: null },
			{ agentCode: KARINA, name: "VILLAMOR, KARINA", rate: null },
		],
		entered: 0,
		lastEdit: null,
	});
});

it("reads back what the admin typed, counts it, and notes them by name", async () => {
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: ALEX, rate: 86.5 }],
		ADMIN,
	);

	expect(await readPersistencyMonth(db, AUGUST)).toEqual({
		month: AUGUST,
		entries: [
			{ agentCode: ALEX, name: "SANDOVAL, ALEX", rate: 86.5 },
			{ agentCode: KARINA, name: "VILLAMOR, KARINA", rate: null },
		],
		entered: 1,
		// the seat's own display name, never the id the entry stores
		lastEdit: { by: "REYES, MARIA", at: expect.any(String) },
	});
});

it("notes the newest edit the month carries, not the first", async () => {
	await db.insert(user).values({
		id: "seat-um",
		name: "CRUZ, DIEGO",
		email: "um@example.com",
		role: "um",
		status: "active",
	});
	// a save stamps one clock over the whole card, so two edits apart are stamped here instead
	await db.insert(persistencyEntry).values([
		{
			agentCode: ALEX,
			month: AUGUST,
			rate: 86.5,
			enteredBy: ADMIN,
			enteredAt: new Date("2026-09-01T02:00:00.000Z"),
		},
		{
			agentCode: KARINA,
			month: AUGUST,
			rate: 91,
			enteredBy: "seat-um",
			enteredAt: new Date("2026-09-04T09:30:00.000Z"),
		},
	]);

	expect((await readPersistencyMonth(db, AUGUST)).lastEdit).toEqual({
		by: "CRUZ, DIEGO",
		// 09:30 utc is the same manila day, eight hours on
		at: "2026-09-04",
	});
});

it("clears a rate back to blank rather than storing a zero", async () => {
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: ALEX, rate: 86.5 }],
		ADMIN,
	);
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: ALEX, rate: null }],
		ADMIN,
	);

	const { entries, entered, lastEdit } = await readPersistencyMonth(db, AUGUST);

	expect(entries.find((entry) => entry.agentCode === ALEX)?.rate).toBeNull();
	expect(entered).toBe(0);
	// the cleared row is gone, so the month carries no edit to note
	expect(lastEdit).toBeNull();
});

it("keeps each month's entries to itself", async () => {
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: ALEX, rate: 86.5 }],
		ADMIN,
	);

	const july = await readPersistencyMonth(db, "2026-07");

	expect(july.entries.map((entry) => entry.rate)).toEqual([null, null]);
	expect(july.entered).toBe(0);
});

it("offers twelve months, newest first, opening on the month just closed", () => {
	const months = pickableMonths("2026-09-20");

	expect(months).toHaveLength(12);
	// september is still running, so the newest month pru has stated is august
	expect(months[0]).toBe("2026-08");
	expect(months.at(-1)).toBe("2025-09");
	expect([...months].sort().reverse()).toEqual(months);
});

it("counts back into the year before when the month just closed is december", () => {
	expect(pickableMonths("2026-01-03")).toEqual([
		"2025-12",
		"2025-11",
		"2025-10",
		"2025-09",
		"2025-08",
		"2025-07",
		"2025-06",
		"2025-05",
		"2025-04",
		"2025-03",
		"2025-02",
		"2025-01",
	]);
});

it("spans two years when the month just closed is january", () => {
	const months = pickableMonths("2026-02-01");

	expect(months[0]).toBe("2026-01");
	expect(months[1]).toBe("2025-12");
	expect(months.at(-1)).toBe("2025-02");
});

it("drops an agent from the months after they left, and keeps the one they left in", async () => {
	await db
		.update(agent)
		.set({ terminationDate: "2026-07-20" })
		.where(eq(agent.agentCode, KARINA));

	const july = await readPersistencyMonth(db, "2026-07");
	const august = await readPersistencyMonth(db, AUGUST);

	expect(july.entries.map((entry) => entry.agentCode)).toEqual([ALEX, KARINA]);
	expect(august.entries.map((entry) => entry.agentCode)).toEqual([ALEX]);
});

it("still lists an agent tagged inactive, in the months after the tag, while a delisted one drops out", async () => {
	await db.insert(agent).values({
		agentCode: "70106991",
		name: "OCAMPO, BEN",
		appointmentDate: "2024-01-15",
		terminationDate: "2026-07-20",
	});
	await db
		.update(agent)
		.set({ inactiveSince: "2026-08-10" })
		.where(eq(agent.agentCode, KARINA));

	const august = await readPersistencyMonth(db, AUGUST);
	const september = await readPersistencyMonth(db, "2026-09");

	// the delisted agent's absence proves the read is live; the inactive one is still on it
	expect(august.entries.map((entry) => entry.agentCode)).toEqual([
		ALEX,
		KARINA,
	]);
	expect(september.entries.map((entry) => entry.agentCode)).toEqual([
		ALEX,
		KARINA,
	]);
	expect(await countPersistencyMissing(db, "2026-09")).toBe(2);
});

it("names a seated agent by the seat, a seatless code by the roster, a to z by that name", async () => {
	const SEATED = "70100001";
	await db.insert(agent).values({ agentCode: SEATED, name: null });
	await db.insert(user).values({
		id: "seat-abad",
		name: "ABAD, ZOE",
		email: "zoe@example.com",
		role: "agent",
		status: "active",
		agentCode: SEATED,
	});

	const { entries } = await readPersistencyMonth(db, AUGUST);
	expect(entries.map((row) => [row.agentCode, row.name])).toEqual([
		[SEATED, "ABAD, ZOE"],
		[ALEX, "SANDOVAL, ALEX"],
		[KARINA, "VILLAMOR, KARINA"],
	]);
});

it("counts no agent missing a rate on a unit with no agents", async () => {
	await db.delete(agent);
	expect(await countPersistencyMissing(db, AUGUST)).toBe(0);
});

it("counts every agent in force when nobody has a rate entered", async () => {
	expect(await countPersistencyMissing(db, AUGUST)).toBe(2);
});

it("counts only the agents still missing a rate once some are entered", async () => {
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: ALEX, rate: 86.5 }],
		ADMIN,
	);
	expect(await countPersistencyMissing(db, AUGUST)).toBe(1);
});

it("counts no agent who was not in force over the month", async () => {
	await db.insert(agent).values([
		{
			agentCode: "70200001",
			name: "LEFT, BEFORE",
			terminationDate: "2026-07-31",
		},
		{
			agentCode: "70200002",
			name: "JOINED, AFTER",
			appointmentDate: "2026-09-01",
		},
	]);
	expect(await countPersistencyMissing(db, AUGUST)).toBe(2);
});

it("counts a rate entered for another month as missing for this one", async () => {
	await savePersistencyMonth(
		db,
		"2026-07",
		[{ agentCode: ALEX, rate: 90 }],
		ADMIN,
	);
	expect(await countPersistencyMissing(db, AUGUST)).toBe(2);
});

it("matches the persistency card's blank lines for the same month", async () => {
	await db.insert(agent).values({ agentCode: "70200003", name: "NEW, SEAT" });
	await savePersistencyMonth(
		db,
		AUGUST,
		[{ agentCode: KARINA, rate: 80 }],
		ADMIN,
	);
	const card = await readPersistencyMonth(db, AUGUST);
	expect(await countPersistencyMissing(db, AUGUST)).toBe(2);
	expect(card.entries.length - card.entered).toBe(2);
});
