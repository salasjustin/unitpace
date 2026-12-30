import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, persistencyEntry, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { missingPersistencyFor } from "./signed-in.server";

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

it("reads nothing for an agent seat", async () => {
	const unreachable = new Proxy({} as Db, {
		get: () => {
			throw new Error("an agent seat read the db");
		},
	});
	expect(
		await missingPersistencyFor(unreachable, "agent", "2026-09-22"),
	).toBeNull();
});

it("counts, for a um, the agents with no rate for the month the persistency tab opens on", async () => {
	// september's own rates aren't stated yet: the tab opens on august
	await db.insert(persistencyEntry).values({
		agentCode: ALEX,
		month: "2026-08",
		rate: 90,
		enteredBy: ADMIN,
	});
	await db.insert(persistencyEntry).values({
		agentCode: KARINA,
		month: "2026-09",
		rate: 90,
		enteredBy: ADMIN,
	});
	expect(await missingPersistencyFor(db, "um", "2026-09-22")).toEqual({
		count: 1,
		month: "2026-08",
	});
});

it("counts for an admin, who browses the um area too", async () => {
	expect(await missingPersistencyFor(db, "admin", "2026-09-22")).toEqual({
		count: 2,
		month: "2026-08",
	});
});

it("reads no notice, and logs, when the count read fails", async () => {
	const failure = new Error("D1_ERROR: network connection lost");
	// every builder call chains back to itself; awaiting the query rejects
	const failing: Db = new Proxy(() => {}, {
		get: (_target, key) =>
			key === "then"
				? (_resolve: unknown, reject: (reason: unknown) => void) =>
						reject(failure)
				: () => failing,
	}) as unknown as Db;
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		expect(await missingPersistencyFor(failing, "um", "2026-09-22")).toBeNull();
		expect(logged).toHaveBeenCalledWith("persistency count not read", failure);
	} finally {
		logged.mockRestore();
	}
});
