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
import { readUnitAgentProduction } from "./production.server";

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
const MONTH = { scope: "month" } as const;

const ALEX = "70180023";
const MIA = "70106992";
const ENRICO = "70106993";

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

async function seedSeat(seat: {
	name: string;
	agentCode: string;
	role?: SeatRole;
	terminationDate?: string;
}): Promise<string> {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		name: seat.name,
		appointmentDate: "2024-01-01",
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

/** the um, and one nap pull over september imported by them */
async function seedUnit(): Promise<string> {
	const um = await seedSeat({
		name: "SANDOVAL, ALEX",
		agentCode: ALEX,
		role: "um",
	});
	await db.insert(carrierSnapshot).values({
		id: "snap-1",
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: "2026-09-01",
		coverageTo: TODAY,
		importedBy: um,
	});
	return "snap-1";
}

let policies = 0;

const seedSale = (
	snapshotId: string,
	sale: { agentCode: string; date: string; api: number },
) =>
	db.insert(napRow).values({
		policyNumber: String(10000001 + policies++),
		transactionDate: sale.date,
		accountType: "IS",
		contractTypeCode: "RLP",
		agentCode: sale.agentCode,
		agentName: sale.agentCode,
		api: sale.api,
		ccCredit: 1,
		snapshotId,
	});

it("reads one agent's production as they read their own, their row marked on the board", async () => {
	const pull = await seedUnit();
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSale(pull, { agentCode: ALEX, date: "2026-09-04", api: 300_000 });
	await seedSale(pull, { agentCode: MIA, date: "2026-09-05", api: 120_000 });
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 80_000 });

	const { production } = await readUnitAgentProduction(
		db,
		{ ...MONTH, agent: MIA },
		TODAY,
	);

	expect(production?.carrier?.api).toBe(120_000);
	expect(production?.rank?.production?.place).toBe(2);
	expect(
		production?.leaderboard.production
			.filter((row) => row.isViewer)
			.map((row) => row.name),
	).toEqual(["TAN, MIA"]);
	expect(production?.promotion).not.toBeNull();
});

it("reads no agent for a code the unit has never carried, and still offers the unit", async () => {
	await seedUnit();
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });

	const read = await readUnitAgentProduction(
		db,
		{ ...MONTH, agent: "99999999" },
		TODAY,
	);

	expect(read.production).toBeNull();
	expect(read.choices.map((choice) => choice.name)).toEqual([
		"SANDOVAL, ALEX",
		"TAN, MIA",
	]);
});

it("still reads a delisted agent, though the filter no longer offers them", async () => {
	const pull = await seedUnit();
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-10",
	});
	await seedSale(pull, { agentCode: ENRICO, date: "2026-09-06", api: 80_000 });

	const read = await readUnitAgentProduction(
		db,
		{ ...MONTH, agent: ENRICO },
		TODAY,
	);

	expect(read.production?.carrier?.api).toBe(80_000);
	expect(read.choices.map((choice) => choice.agentCode)).toEqual([ALEX]);
});

it("reads no agent with none named", async () => {
	await seedUnit();

	expect(
		(await readUnitAgentProduction(db, MONTH, TODAY)).production,
	).toBeNull();
});
