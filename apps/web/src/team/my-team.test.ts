import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, type SeatRole, type SeatStatus, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { leadsTeam, readMyTeam } from "./my-team.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

// my team is the unit tree narrowed to one leader: each test seeds the whole unit
beforeEach(async () => {
	await db.batch([db.delete(user), db.delete(agent)]);
});

const TODAY = "2026-09-18";

let seq = 0;

interface SeatSeed {
	name: string;
	agentCode: string;
	reportsTo?: string | null;
	role?: SeatRole;
	status?: SeatStatus;
	terminationDate?: string | null;
}

async function seedSeat(seat: SeatSeed) {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		reportsTo: seat.reportsTo ?? null,
		terminationDate: seat.terminationDate ?? null,
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `myteam${seq}@example.test`,
		role: seat.role ?? "agent",
		status: seat.status ?? "active",
		agentCode: seat.agentCode,
		createdAt: new Date(`${TODAY}T00:00:00Z`),
	});
}

/** the um heads the unit and is never a row: every test needs one for the top level to mean anything */
const seedUm = (agentCode = "70100000") =>
	seedSeat({ name: "Unit Manager", agentCode, role: "um" });

const names = (members: { name: string }[]) => members.map((m) => m.name);

it("nests everyone under the leader and counts every level below them", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});
	await seedSeat({ name: "Bea", agentCode: "70100009", reportsTo: "70100005" });
	// a seat outside the leader's subtree, which neither nests nor counts
	await seedSeat({ name: "Paolo", agentCode: "70100010" });

	const myTeam = await readMyTeam(db, "70100002", TODAY);

	expect(myTeam?.me.name).toBe("Teresita");
	expect(names(myTeam?.me.directs ?? [])).toEqual(["Karina"]);
	expect(names(myTeam?.me.directs[0]?.directs ?? [])).toEqual(["Bea"]);
	expect(myTeam?.downline).toBe(2);
});

it("answers a leader with nobody under them", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	const myTeam = await readMyTeam(db, "70100002", TODAY);

	expect(myTeam?.me.directs).toEqual([]);
	expect(myTeam?.downline).toBe(0);
});

it("finds nobody for a code no live seat carries", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		status: "closed",
		terminationDate: "2026-09-17",
	});

	expect(await readMyTeam(db, "70100099", TODAY)).toBeNull();
	expect(await readMyTeam(db, "70100008", TODAY)).toBeNull();
});

it("leaves a delisted agent off the leader's team, handing their own directs up to the leader", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		reportsTo: "70100002",
		status: "closed",
		terminationDate: "2026-09-17",
	});
	await seedSeat({ name: "Bea", agentCode: "70100009", reportsTo: "70100008" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	const myTeam = await readMyTeam(db, "70100002", TODAY);

	expect(names(myTeam?.me.directs ?? [])).toEqual(["Bea", "Karina"]);
	expect(myTeam?.downline).toBe(2);
});

it("leads no team when everyone under the code is delisted", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		reportsTo: "70100002",
		status: "closed",
		terminationDate: "2026-09-17",
	});

	expect(await leadsTeam(db, "70100002", TODAY)).toBe(false);
});

it("leads a team when anyone is under the code, and not otherwise", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	expect(await leadsTeam(db, "70100002", TODAY)).toBe(true);
	expect(await leadsTeam(db, "70100005", TODAY)).toBe(false);
});

it("leads nothing without a line of the unit to lead", async () => {
	await seedUm("70100000");
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	// the um heads the unit rather than sitting in it, and an admin carries no code at all
	expect(await leadsTeam(db, "70100000", TODAY)).toBe(false);
	expect(await leadsTeam(db, null, TODAY)).toBe(false);
});
