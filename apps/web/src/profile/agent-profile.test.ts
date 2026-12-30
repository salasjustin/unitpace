import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { ReportType } from "@/carrier/report";
import { createDb, type Db } from "@/db/client";
import { account, agent, carrierSnapshot, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readAgentProfile } from "./agent-profile.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const DIVINA = "70180042";

// snapshots point at the seat that imported them, accounts at the seat they sign in to
beforeEach(async () => {
	await db.batch([
		db.delete(account),
		db.delete(carrierSnapshot),
		db.delete(user),
		db.delete(agent),
	]);
});

let seq = 0;

interface SeatSeed {
	name: string;
	/** null for an admin, who has no agent row either */
	agentCode?: string | null;
	mobile?: string | null;
	/** the carrier's spelling on the agent row, where it differs from the seat's */
	agentName?: string | null;
	appointmentDate?: string | null;
	/** skipped for a seat whose code the carrier has never reported */
	agentRow?: boolean;
}

async function seedSeat(seat: SeatSeed): Promise<string> {
	seq += 1;
	const agentCode = seat.agentCode === undefined ? DIVINA : seat.agentCode;
	if (agentCode !== null && seat.agentRow !== false) {
		await db.insert(agent).values({
			agentCode,
			name: seat.agentName === undefined ? seat.name : seat.agentName,
			appointmentDate:
				seat.appointmentDate === undefined
					? "2023-08-05"
					: seat.appointmentDate,
		});
	}
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `seat${seq}@example.test`,
		role: "agent",
		status: "active",
		mobile: seat.mobile ?? null,
		agentCode,
	});
	return `seat-${seq}`;
}

let links = 0;

const seedLink = (seatId: string, providerId: string) =>
	db.insert(account).values({
		id: `link-${++links}`,
		accountId: `${providerId}-${links}`,
		providerId,
		userId: seatId,
		updatedAt: new Date(),
	});

let pulls = 0;

/** one stored pull of a report, over the window it covered */
const seedPull = (
	importedBy: string,
	reportType: ReportType,
	coverage: { from: string; to: string },
) =>
	db.insert(carrierSnapshot).values({
		id: `snap-${++pulls}`,
		reportType,
		pullerCode: DIVINA,
		pullerName: "ESPINO, DIVINA GRACE",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: coverage.from,
		coverageTo: coverage.to,
		importedBy,
	});

it("returns the mobile and the agent record the session does not carry", async () => {
	const seatId = await seedSeat({
		name: "Divina Grace Espino",
		agentName: "ESPINO, DIVINA GRACE",
		mobile: "0917 555 0142",
	});
	await seedPull(seatId, "AGENT_LIST", {
		from: "2026-09-01",
		to: "2026-09-15",
	});

	expect(await readAgentProfile(db, seatId)).toEqual({
		mobile: "0917 555 0142",
		providers: [{ provider: "google", linked: false }],
		record: {
			agentCode: DIVINA,
			name: "ESPINO, DIVINA GRACE",
			appointmentDate: "2023-08-05",
		},
		asOf: "2026-09-15",
	});
});

it("reads a seat that has typed no mobile", async () => {
	const seatId = await seedSeat({ name: "Divina Grace Espino" });

	expect(await readAgentProfile(db, seatId)).toMatchObject({ mobile: null });
});

it("marks the provider this seat has linked", async () => {
	const seatId = await seedSeat({ name: "Divina Grace Espino" });
	await seedLink(seatId, "google");

	expect((await readAgentProfile(db, seatId)).providers).toEqual([
		{ provider: "google", linked: true },
	]);
});

it("takes the as-of from the newest agent list pull, never from another report", async () => {
	const seatId = await seedSeat({ name: "Divina Grace Espino" });
	await seedPull(seatId, "AGENT_LIST", {
		from: "2026-08-01",
		to: "2026-08-31",
	});
	await seedPull(seatId, "AGENT_LIST", {
		from: "2026-09-01",
		to: "2026-09-15",
	});
	await seedPull(seatId, "NAP", { from: "2026-09-01", to: "2026-09-19" });

	expect(await readAgentProfile(db, seatId)).toMatchObject({
		asOf: "2026-09-15",
	});
});

it("reads before the first agent list pull", async () => {
	const seatId = await seedSeat({ name: "Divina Grace Espino" });
	await seedPull(seatId, "NAP", { from: "2026-09-01", to: "2026-09-19" });

	expect(await readAgentProfile(db, seatId)).toMatchObject({ asOf: null });
});

it("reads a seat whose code the carrier has never reported", async () => {
	const seatId = await seedSeat({
		name: "Divina Grace Espino",
		agentRow: false,
	});

	expect(await readAgentProfile(db, seatId)).toMatchObject({ record: null });
});

it("reads a seat carrying no agent code at all", async () => {
	const seatId = await seedSeat({ name: "Ana Reyes", agentCode: null });

	expect(await readAgentProfile(db, seatId)).toMatchObject({ record: null });
});

it("tells an agent row the carrier has named nothing on from a missing one", async () => {
	const seatId = await seedSeat({
		name: "Divina Grace Espino",
		agentName: null,
		appointmentDate: null,
	});

	expect((await readAgentProfile(db, seatId)).record).toEqual({
		agentCode: DIVINA,
		name: null,
		appointmentDate: null,
	});
});

it("never counts another seat's link as this seat's own", async () => {
	const seatId = await seedSeat({ name: "Divina Grace Espino" });
	const other = await seedSeat({ name: "Mia Tan", agentCode: "70106992" });
	await seedLink(other, "google");

	expect((await readAgentProfile(db, seatId)).providers).toEqual([
		{ provider: "google", linked: false },
	]);
});
