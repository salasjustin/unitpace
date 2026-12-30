import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	type SeatRole,
	snapshotAgent,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readLeaderboard } from "./leaderboard.server";
import { readRankField } from "./rank-field.server";
import { readWhereYouRankAs } from "./where-you-rank.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

/** the manila day every board below is read on; the month is sixteen days old */
const TODAY = "2026-09-16";
const MONTH_TO_DATE = { start: "2026-09-01", end: TODAY };

const ALEX = "70180023";
const MIA = "70106992";
const ENRICO = "70106993";
const KATRINA = "70106994";
const DANICA = "70106995";

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(snapshotAgent),
		db.delete(carrierSnapshot),
		db.delete(user),
		db.delete(agent),
	]);
});

let seq = 0;

interface SeatSeed {
	name: string;
	agentCode: string | null;
	role?: SeatRole;
}

/** one seat, with the agent row the roster joins through wherever it carries a code */
async function seedSeat(seat: SeatSeed): Promise<string> {
	seq += 1;
	if (seat.agentCode !== null) {
		await db.insert(agent).values({
			agentCode: seat.agentCode,
			name: seat.name,
			appointmentDate: "2024-01-01",
			terminationDate: null,
		});
	}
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

/** one stored nap pull over the window it covered, imported by the unit manager's seat */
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

it("ranks the whole unit on issued sales, the unit manager among them", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSale(pull, {
		agentCode: ALEX,
		date: "2026-09-04",
		api: 300_000,
		cases: 3,
	});
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 80_000 });

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	expect(board.period).toEqual(MONTH_TO_DATE);
	expect(board.asOf).toBe(TODAY);
	expect(board.production.map((row) => [row.name, row.place, row.api])).toEqual(
		[
			["SANDOVAL, ALEX", 1, 300_000],
			["TAN, MIA", 2, 120_000],
			["BACANI, ENRICO", 3, 80_000],
		],
	);
	expect(board.production[0]?.cases).toBe(3);
	expect(board.production.map((row) => row.isUnitManager)).toEqual([
		true,
		false,
		false,
	]);
});

it("flags the viewer's own row and nobody else's", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	// the viewer is a row in the field like any other, never a fourth object beside it
	expect(board.production.filter((row) => row.isViewer)).toHaveLength(1);
	expect(board.production.find((row) => row.isViewer)?.name).toBe("TAN, MIA");
	expect(board.production).toHaveLength(3);
});

it("crowns the top three on the period the board shows, gold to bronze", async () => {
	const pull = await seedPull("2025-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 500_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 300_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 200_000 });
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-09-07",
		api: 100_000,
	});
	// the board crowns its own month, so a year that dwarfs everyone's crowns nothing here
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2025-11-07",
		api: 9_000_000,
	});

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	expect(board.production.map((row) => [row.name, row.crown])).toEqual([
		["SANDOVAL, ALEX", 1],
		["TAN, MIA", 2],
		["BACANI, ENRICO", 3],
		["REYES, KATRINA", null],
	]);
});

it("crowns nobody on a board every agent is level at nothing on", async () => {
	await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	// nobody has written a sale, so every figure is a real zero

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	expect(board.production.map((row) => row.crown)).toEqual([null, null, null]);
});

it("marks a shared place on every row holding it, and skips the places it consumed", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSeat({ name: "CRUZ, DANICA", agentCode: DANICA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	// three level on second: a marker that compared neighbouring rows would miss one of them
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 120_000 });
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-09-07",
		api: 120_000,
	});
	await seedSale(pull, { agentCode: DANICA, date: "2026-09-08", api: 80_000 });

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	expect(
		board.production.map((row) => [row.name, row.place, row.sharedPlace]),
	).toEqual([
		["SANDOVAL, ALEX", 1, false],
		["BACANI, ENRICO", 2, true],
		["REYES, KATRINA", 2, true],
		["TAN, MIA", 2, true],
		["CRUZ, DANICA", 5, false],
	]);
});

it("leaves a seat carrying no agent code off the board", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	// an admin who does not sell is in no ranking at all, and reads the boards without a row
	await seedSeat({ name: "OCAMPO, LIZA", agentCode: null, role: "admin" });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });

	const board = await readLeaderboard(db, { agentCode: null }, MONTH_TO_DATE);

	expect(board.production.map((row) => row.name)).toEqual([
		"SANDOVAL, ALEX",
		"TAN, MIA",
	]);
	expect(board.production.some((row) => row.isViewer)).toBe(false);
});

it("reads the board and the viewer's rank off one field read, as each reads it alone", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	const viewer = { agentCode: MIA };
	const field = await readRankField(db, MONTH_TO_DATE);
	const board = await readLeaderboard(db, viewer, MONTH_TO_DATE);
	const rank = await readWhereYouRankAs(db, viewer, TODAY);

	// a seat joining after the field was read: a reading off the held field doesn't see them
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });

	expect(await readLeaderboard(db, viewer, MONTH_TO_DATE, field)).toEqual(
		board,
	);
	expect(await readWhereYouRankAs(db, viewer, TODAY, field)).toEqual(rank);
});

const YEAR_TO_DATE = { start: "2026-01-01", end: TODAY };

it("ranks and crowns year to date apart from month to date where earlier months carry sales", async () => {
	const pull = await seedPull("2026-01-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 400_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 300_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 200_000 });
	// katrina sold nothing this month and more than anyone in march
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-03-07",
		api: 1_000_000,
	});

	const month = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);
	const year = await readLeaderboard(db, { agentCode: MIA }, YEAR_TO_DATE);

	expect(month.production.map((row) => [row.name, row.crown])).toEqual([
		["SANDOVAL, ALEX", 1],
		["TAN, MIA", 2],
		["BACANI, ENRICO", 3],
		["REYES, KATRINA", null],
	]);
	expect(year.period).toEqual(YEAR_TO_DATE);
	expect(year.production.map((row) => [row.name, row.api, row.crown])).toEqual([
		["REYES, KATRINA", 1_000_000, 1],
		["SANDOVAL, ALEX", 400_000, 2],
		["TAN, MIA", 300_000, 3],
		["BACANI, ENRICO", 200_000, null],
	]);
});

it("totals the board's own rows, the unit total every share is read against", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSale(pull, {
		agentCode: ALEX,
		date: "2026-09-04",
		api: 58_253.5,
		cases: 2,
	});
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 36_000.2 });
	await seedSale(pull, {
		agentCode: ENRICO,
		date: "2026-09-06",
		api: 20_400.1,
	});

	const board = await readLeaderboard(db, { agentCode: MIA }, MONTH_TO_DATE);

	expect(board.total).toEqual({ api: 114_653.8, cases: 4 });
});

it("ranks a span ending mid-month on the rows inside it and none after", async () => {
	const pull = await seedPull("2026-09-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-03", api: 100_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 60_000 });
	// the day after the span closes: this would put mia first
	await seedSale(pull, { agentCode: MIA, date: "2026-09-11", api: 90_000 });

	const span = { start: "2026-09-02", end: "2026-09-10" };
	const board = await readLeaderboard(db, { agentCode: MIA }, span);

	expect(board.production.map((row) => [row.name, row.place, row.api])).toEqual(
		[
			["SANDOVAL, ALEX", 1, 100_000],
			["TAN, MIA", 2, 60_000],
		],
	);
	expect(board.total).toEqual({ api: 160_000, cases: 2 });
});

it("ranks and crowns a span from mid-month into the next on that span alone", async () => {
	const pull = await seedPull("2026-07-01", TODAY);
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSeat({ name: "REYES, KATRINA", agentCode: KATRINA });
	await seedSale(pull, { agentCode: ALEX, date: "2026-07-20", api: 100_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-08-10", api: 300_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-07-31", api: 200_000 });
	// either side of the span: these would put katrina first and alex over enrico
	await seedSale(pull, {
		agentCode: KATRINA,
		date: "2026-07-14",
		api: 900_000,
	});
	await seedSale(pull, { agentCode: ALEX, date: "2026-08-11", api: 500_000 });

	const span = { start: "2026-07-15", end: "2026-08-10" };
	const board = await readLeaderboard(db, { agentCode: MIA }, span);

	expect(board.period).toEqual(span);
	expect(
		board.production.map((row) => [row.name, row.place, row.api, row.crown]),
	).toEqual([
		["TAN, MIA", 1, 300_000, 1],
		["BACANI, ENRICO", 2, 200_000, 2],
		["SANDOVAL, ALEX", 3, 100_000, 3],
		["REYES, KATRINA", 4, 0, null],
	]);
});

it("bounds the board's custom picker by the pulls that reached anyone", async () => {
	const reached = await seedPull("2025-09-01", TODAY);
	await db
		.insert(snapshotAgent)
		.values({ snapshotId: reached, agentCode: ALEX });
	// reached nobody, so its wider window bounds nothing
	await db.insert(carrierSnapshot).values({
		id: "snap-empty",
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: "2024-01-01",
		coverageTo: "2026-12-31",
		importedBy: `seat-${seq}`,
	});

	const board = await readLeaderboard(db, { agentCode: ALEX }, MONTH_TO_DATE);

	expect(board.bounds).toEqual({ earliest: "2025-09-01", latest: TODAY });
});
