import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	type SeatRole,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readRankField } from "./rank-field.server";
import type { ProductionRank, WhereYouRank } from "./where-you-rank.server";
import { readWhereYouRank, readWhereYouRankAs } from "./where-you-rank.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

/** the manila day every reading below is taken on; the month is sixteen days old */
const TODAY = "2026-09-16";

const ALEX = "70180023";
const MIA = "70106992";
const ENRICO = "70106993";
const KATRINA = "70106994";

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(carrierSnapshot),
		db.delete(user),
		db.delete(agent),
	]);
});

let seq = 0;

interface SeatSeed {
	name: string;
	agentCode: string;
	role?: SeatRole;
	appointmentDate?: string;
	terminationDate?: string | null;
}

/** one seat carrying an agent code: the agent row the roster joins through, and the user row */
async function seedSeat(seat: SeatSeed): Promise<string> {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		name: seat.name,
		appointmentDate: seat.appointmentDate ?? "2024-01-01",
		terminationDate: seat.terminationDate ?? null,
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `seat${seq}@example.test`,
		role: seat.role ?? "agent",
		status: "active",
		agentCode: seat.agentCode,
	});
	return `seat-${seq}`;
}

let pulls = 0;

/** one stored nap pull over the window it covered, imported by whichever seat is around */
async function seedPull(from: string, to: string): Promise<string> {
	const id = `snap-${++pulls}`;
	const importer = await seedSeat({
		name: "SANDOVAL, ALEX",
		agentCode: ALEX,
		role: "um",
	});
	await db.insert(carrierSnapshot).values({
		id,
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: from,
		coverageTo: to,
		importedBy: importer,
	});
	return id;
}

let policies = 0;

const seedSale = (
	snapshotId: string,
	sale: { agentCode: string; date: string; api: number; cases?: number },
) =>
	db.insert(napRow).values({
		policyNumber: String(10000001 + policies++),
		transactionDate: sale.date,
		accountType: "IS",
		contractTypeCode: "RLP",
		agentCode: sale.agentCode,
		agentName: sale.agentCode,
		api: sale.api,
		ccCredit: sale.cases ?? 1,
		snapshotId,
	});

/** a standing the field holds a reading for; a null one is a failed arrangement, not a result */
function ranked(
	standing: WhereYouRank,
): WhereYouRank & { production: ProductionRank } {
	const { production } = standing;
	if (production === null)
		throw new Error("expected the field to carry this agent");
	return { ...standing, production };
}

it("places the agent on the unit's own issued sales, best first", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 80_000 });

	const rank = ranked(await readWhereYouRank(db, MIA, TODAY));

	expect(rank.period).toEqual({ start: "2026-09-01", end: TODAY });
	expect(rank.fieldSize).toBe(3);
	expect(rank.production.place).toBe(2);
	expect(rank.production.api).toBe(120_000);
	expect(rank.production.behind).toBe(180_000);
	expect(rank.asOf).toBe(TODAY);
});

it("gives agents level on issued sales one place, and skips the next", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 120_000 });
	await seedSale(pull, { agentCode: KATRINA, date: "2026-09-07", api: 80_000 });

	const level = ranked(await readWhereYouRank(db, ENRICO, TODAY));
	const under = ranked(await readWhereYouRank(db, KATRINA, TODAY));

	expect(level.production.place).toBe(2);
	expect(level.production.behind).toBe(180_000);
	expect(level.production.behindPlace).toBe(1);
	// two agents hold second, so the agent under them holds fourth and third goes unheld
	expect(under.production.place).toBe(4);
	expect(under.production.behind).toBe(40_000);
	// the place they chase is the one held above them, never their own less one: nobody is third
	expect(under.production.behindPlace).toBe(2);
});

it("leaves the agent in first place with no distance to draw", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 80_000 });

	const rank = ranked(await readWhereYouRank(db, MIA, TODAY));

	expect(rank.production.place).toBe(1);
	expect(rank.production.behind).toBeNull();
	expect(rank.production.behindPlace).toBeNull();
});

it("still ranks an agent who has produced nothing, at the bottom", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });

	const rank = ranked(await readWhereYouRank(db, MIA, TODAY));

	expect(rank.production.place).toBe(2);
	expect(rank.production.api).toBe(0);
	expect(rank.production.cases).toBe(0);
	expect(rank.production.behind).toBe(300_000);
	expect(rank.fieldSize).toBe(2);
});

it("crowns the top three on the trailing twelve months, gold to bronze", async () => {
	const pull = await seedPull("2025-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-02-04", api: 500_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2025-11-06", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 200_000 });
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-03-07",
		api: 100_000,
	});
	// the window opens on 2025-10-01, so a year-old sale counts towards nothing here
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2025-09-15",
		api: 900_000,
	});

	expect((await readWhereYouRank(db, ALEX, TODAY)).crown).toBe(1);
	expect((await readWhereYouRank(db, ENRICO, TODAY)).crown).toBe(2);
	expect((await readWhereYouRank(db, MIA, TODAY)).crown).toBe(3);
	expect((await readWhereYouRank(db, KATRINA, TODAY)).crown).toBeNull();
});

it("shares a crown between agents level over the twelve months, leaving the next uncrowned", async () => {
	const pull = await seedPull("2025-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-02-04", api: 500_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-03-05", api: 300_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-04-06", api: 300_000 });
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-05-07",
		api: 100_000,
	});

	expect((await readWhereYouRank(db, MIA, TODAY)).crown).toBe(2);
	expect((await readWhereYouRank(db, ENRICO, TODAY)).crown).toBe(2);
	// second is held twice, so third goes unheld and the agent under them is fourth
	expect((await readWhereYouRank(db, KATRINA, TODAY)).crown).toBeNull();
});

it("crowns no leaver the year's field still carries, however much they sold", async () => {
	const pull = await seedPull("2025-10-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-02-20",
	});
	await seedSale(pull, { agentCode: ENRICO, date: "2026-02-04", api: 900_000 });
	await seedSale(pull, { agentCode: ALEX, date: "2026-03-04", api: 500_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-04-05", api: 300_000 });
	const field = await readRankField(db, { start: "2026-01-01", end: TODAY });

	expect(field.seats.map((seat) => seat.agentCode)).toContain(ENRICO);
	expect((await readWhereYouRank(db, ENRICO, TODAY, field)).crown).toBeNull();
	expect((await readWhereYouRank(db, ALEX, TODAY, field)).crown).toBe(1);
	expect((await readWhereYouRank(db, MIA, TODAY, field)).crown).toBe(2);
});

it("keeps the viewer's crown over a range from before they were appointed", async () => {
	const pull = await seedPull("2025-10-01", TODAY);
	await seedSeat({
		name: "TAN, MIA",
		agentCode: MIA,
		appointmentDate: "2026-06-01",
	});
	await seedSale(pull, { agentCode: ALEX, date: "2026-02-04", api: 100_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-07-05", api: 300_000 });
	const field = await readRankField(db, {
		start: "2026-02-01",
		end: "2026-03-31",
	});

	const standing = await readWhereYouRank(db, MIA, TODAY, field);

	expect(standing.production).toBeNull();
	expect(standing.crown).toBe(1);
});

/** the manila day the month after TODAY is read on, with the leaver's last day behind it */
const NEXT_MONTH = "2026-10-14";

/**
 * a four-strong field one of whom left on the tenth, selling in both months. nothing in
 * `readWhereYouRank` reads a seat's status: the field is `rosterRows` over the window it asks for,
 * and that keeps a seat whose termination date falls on or after the window's start. the window
 * opens on the first of the read month, so the leaver is inside september's and outside october's
 */
async function seedFieldLosingOneOnTheTenth() {
	const pull = await seedPull("2026-09-01", NEXT_MONTH);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-10",
	});
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 100_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 200_000 });
	await seedSale(pull, { agentCode: KATRINA, date: "2026-09-07", api: 50_000 });
	await seedSale(pull, { agentCode: ALEX, date: "2026-10-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-10-05", api: 100_000 });
	await seedSale(pull, { agentCode: KATRINA, date: "2026-10-07", api: 50_000 });
}

it("keeps a seat closed part-way through the month in that month's field", async () => {
	await seedFieldLosingOneOnTheTenth();

	const leaver = ranked(await readWhereYouRank(db, ENRICO, TODAY));
	const under = ranked(await readWhereYouRank(db, MIA, TODAY));

	expect(leaver.production.place).toBe(2);
	expect(under.production.place).toBe(3);
	expect(under.fieldSize).toBe(4);
});

it("drops that seat out of the field once the month it left in has ended", async () => {
	await seedFieldLosingOneOnTheTenth();

	const under = ranked(await readWhereYouRank(db, MIA, NEXT_MONTH));

	expect(under.fieldSize).toBe(3);
	// the place the leaver held is vacated, so whoever was under them moves up into it
	expect(under.production.place).toBe(2);
	expect(under.production.behindPlace).toBe(1);
});

it("reads no rank at all for the leaver, rather than a place past the field", async () => {
	await seedFieldLosingOneOnTheTenth();

	const leaver = await readWhereYouRank(db, ENRICO, NEXT_MONTH);

	// a field of three has no fourth place to put them in: the month holds no reading for them
	expect(leaver.fieldSize).toBe(3);
	expect(leaver.production).toBeNull();
	expect(leaver.period).toEqual({ start: "2026-10-01", end: NEXT_MONTH });
});

it("ranks a seat with no agent code nowhere", async () => {
	expect(await readWhereYouRankAs(db, { agentCode: null }, TODAY)).toBeNull();
});

it("places the agent over the field it is handed, year to date apart from month to date", async () => {
	const pull = await seedPull("2026-01-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 100_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-04-05", api: 500_000 });
	const yearToDate = { start: "2026-01-01", end: TODAY };

	const month = ranked(await readWhereYouRank(db, MIA, TODAY));
	const year = ranked(
		await readWhereYouRank(db, MIA, TODAY, await readRankField(db, yearToDate)),
	);

	expect(month.production).toMatchObject({ place: 2, behind: 200_000 });
	expect(year.period).toEqual(yearToDate);
	expect(year.production).toMatchObject({
		place: 1,
		api: 600_000,
		behind: null,
	});
});
