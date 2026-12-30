import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, type SeatRole, type SeatStatus, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import type { TeamMember } from "./members";
import { readUnitTeam } from "./team.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

// the tree is unit-wide: each test seeds the whole unit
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
	appointmentDate?: string | null;
	terminationDate?: string | null;
	createdAt?: Date;
}

async function seedSeat(seat: SeatSeed) {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		reportsTo: seat.reportsTo ?? null,
		appointmentDate: seat.appointmentDate ?? null,
		terminationDate: seat.terminationDate ?? null,
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `seat${seq}@example.test`,
		role: seat.role ?? "agent",
		status: seat.status ?? "active",
		agentCode: seat.agentCode,
		createdAt: seat.createdAt ?? new Date(`${TODAY}T00:00:00Z`),
	});
}

/** the um heads the unit and is never a row: every test needs one for the top level to mean anything */
const seedUm = (agentCode = "70100000") =>
	seedSeat({ name: "Unit Manager", agentCode, role: "um" });

/** the edge as a second write: d1 enforces the foreign key, so both agent rows must exist first */
const setEdge = (agentCode: string, reportsTo: string) =>
	db.update(agent).set({ reportsTo }).where(eq(agent.agentCode, agentCode));

interface AgentSeed {
	agentCode: string;
	name?: string | null;
	reportsTo?: string | null;
	appointmentDate?: string | null;
	terminationDate?: string | null;
}

/** an agent code as a prism pull leaves it: an agent row and no seat */
const seedAgent = (seed: AgentSeed) =>
	db.insert(agent).values({
		agentCode: seed.agentCode,
		name: seed.name ?? null,
		reportsTo: seed.reportsTo ?? null,
		appointmentDate: seed.appointmentDate ?? null,
		terminationDate: seed.terminationDate ?? null,
	});

const names = (members: { name: string }[]) => members.map((m) => m.name);

it("nests a seat under the agent it reports to", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Karina",
		agentCode: "70100005",
		reportsTo: "70100002",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Teresita"]);
	expect(names(team.directs[0]?.directs ?? [])).toEqual(["Karina"]);
});

it("puts a seat with no edge at the top level, beside the um's own directs", async () => {
	await seedUm();
	await seedSeat({
		name: "Joel",
		agentCode: "70100001",
		reportsTo: "70100000",
	});
	await seedSeat({ name: "Kristine", agentCode: "70100004" });

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Joel", "Kristine"]);
});

it("dates a seat's joining from its agent row", async () => {
	await seedUm();
	await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		appointmentDate: "2021-09-06",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => m.joined)).toEqual(["2021-09-06"]);
});

it("keeps a seat whose termination date has passed, marked delisted from that date", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		status: "closed",
		terminationDate: "2026-09-17",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => [m.name, m.status, m.delistedOn])).toEqual([
		["Nina", "closed", "2026-09-17"],
		["Teresita", "active", null],
	]);
});

it("keeps a seat closed from a date still ahead, carrying its closed status", async () => {
	await seedUm();
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		status: "closed",
		terminationDate: "2026-09-30",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => m.status)).toEqual(["closed"]);
});

it("dates an unopened invite by the manila day the seat was made", async () => {
	await seedUm();
	// 00:30 on the 12th in manila; a utc reading would call it the 11th
	await seedSeat({
		name: "Carla",
		agentCode: "70100011",
		status: "invited",
		createdAt: new Date("2026-09-11T16:30:00Z"),
	});
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => [m.name, m.invitedOn])).toEqual([
		["Carla", "2026-09-12"],
		["Teresita", null],
	]);
});

it("orders each level a to z", async () => {
	await seedUm();
	await seedSeat({ name: "Paolo", agentCode: "70100010" });
	await seedSeat({ name: "Bea", agentCode: "70100009" });
	await seedSeat({
		name: "Liza",
		agentCode: "70100006",
		reportsTo: "70100010",
	});
	await seedSeat({
		name: "Mark",
		agentCode: "70100007",
		reportsTo: "70100010",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Bea", "Paolo"]);
	expect(names(team.directs[1]?.directs ?? [])).toEqual(["Liza", "Mark"]);
});

it("names the um without putting them on the table", async () => {
	await seedUm("70100000");
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	const team = await readUnitTeam(db, TODAY);

	expect(team.manager).toEqual({
		name: "Unit Manager",
		agentCode: "70100000",
	});
	expect(names(team.directs)).toEqual(["Teresita"]);
});

it("names no manager when no seat carries the um role", async () => {
	await seedSeat({ name: "Teresita", agentCode: "70100002" });

	const team = await readUnitTeam(db, TODAY);

	expect(team.manager).toBeNull();
	expect(names(team.directs)).toEqual(["Teresita"]);
});

/** every name in the tree, in order; the depth guard turns a cycle into a message, not a crash */
function flatten(members: TeamMember[], depth = 0): string[] {
	if (depth > 20) throw new Error("the tree does not end");
	return members.flatMap((m) => [m.name, ...flatten(m.directs, depth + 1)]);
}

it("places everyone once when the stored tree already holds a cycle", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedSeat({ name: "Karina", agentCode: "70100005" });
	await seedSeat({ name: "Bea", agentCode: "70100009" });
	await setEdge("70100002", "70100005");
	await setEdge("70100005", "70100002");

	const team = await readUnitTeam(db, TODAY);

	expect(flatten(team.directs).sort()).toEqual(["Bea", "Karina", "Teresita"]);
});

it("carries an imported agent with no seat, keyed apart from the seats", async () => {
	await seedUm();
	await seedAgent({
		agentCode: "70100003",
		name: "Rowena Cruz",
		appointmentDate: "2024-02-01",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs).toEqual([
		{
			id: "agent:70100003",
			name: "Rowena Cruz",
			agentCode: "70100003",
			status: "no_seat",
			joined: "2024-02-01",
			invitedOn: null,
			delistedOn: null,
			inactiveSince: null,
			directs: [],
		},
	]);
});

it("reads a seatless agent the carrier never named as its agent code", async () => {
	await seedUm();
	await seedAgent({ agentCode: "70100003", name: null });

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["70100003"]);
});

it("delists a seatless agent the day after its termination date, not on it", async () => {
	await seedUm();
	await seedAgent({ agentCode: "70100003", terminationDate: "2026-09-17" });
	await seedAgent({ agentCode: "70100012", terminationDate: TODAY });

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => [m.agentCode, m.delistedOn])).toEqual([
		["70100003", "2026-09-17"],
		["70100012", null],
	]);
});

it("hangs a seatless agent under the seat it reports to", async () => {
	await seedUm();
	await seedSeat({ name: "Teresita", agentCode: "70100002" });
	await seedAgent({
		agentCode: "70100003",
		name: "Rowena Cruz",
		reportsTo: "70100002",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Teresita"]);
	expect(names(team.directs[0]?.directs ?? [])).toEqual(["Rowena Cruz"]);
});

it("hangs a seat under the seatless agent it reports to", async () => {
	await seedUm();
	await seedAgent({ agentCode: "70100003", name: "Rowena Cruz" });
	await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		reportsTo: "70100003",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Rowena Cruz"]);
	expect(names(team.directs[0]?.directs ?? [])).toEqual(["Teresita"]);
});

it("leaves one row, the seat's, once an imported code is invited", async () => {
	await seedUm();
	await seedSeat({
		name: "Rowena Cruz",
		agentCode: "70100003",
		status: "invited",
		appointmentDate: "2024-02-01",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(team.directs.map((m) => [m.name, m.status])).toEqual([
		["Rowena Cruz", "invited"],
	]);
});

it("keeps the um's own code off the table beside the seatless agents", async () => {
	await seedUm("70100000");
	await seedAgent({ agentCode: "70100003", name: "Rowena Cruz" });
	await seedSeat({
		name: "Teresita",
		agentCode: "70100002",
		reportsTo: "70100000",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Rowena Cruz", "Teresita"]);
});

it("hangs a seat under its delisted upline", async () => {
	await seedUm();
	await seedSeat({
		name: "Nina",
		agentCode: "70100008",
		status: "closed",
		terminationDate: "2026-09-17",
	});
	await seedSeat({
		name: "Bea",
		agentCode: "70100009",
		reportsTo: "70100008",
	});

	const team = await readUnitTeam(db, TODAY);

	expect(names(team.directs)).toEqual(["Nina"]);
	expect(team.directs[0]?.directs.map((m) => [m.name, m.delistedOn])).toEqual([
		["Bea", null],
	]);
});
