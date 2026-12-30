import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startClient } from "@/clients/clients.server";
import { createDb, type Db } from "@/db/client";
import { agent, client, dismissedOccupation } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	addTypedOccupation,
	foldTypedOccupation,
	leaveTypedOccupation,
	readOccupationSweep,
} from "./occupation-sweep.server";

/**
 * one d1 for the file, migrations and nothing else — so the furnished occupation list is here and
 * every client below was started by a test. nothing wipes between tests and the sweep is unit-wide,
 * so each test types its own word and looks for that row alone
 */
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

/** a fresh agent code per test, as the client tests do: one test's clients reach no other's list */
async function seedAgent() {
	codes += 1;
	const agentCode = `7500${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode });
	return agentCode;
}

it("folds the capitals two agents typed into one row carrying both clients", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Gym doc",
		occupationOther: "Pharmacist",
	});
	await startClient(db, {
		agentCode,
		alias: "Cousin",
		occupationOther: "pharmacist",
	});

	const sweep = await readOccupationSweep(db);

	expect(sweep.typed).toContainEqual({ value: "Pharmacist", clientCount: 2 });
});

it("drops a value the um has left, however the next agent capitalised it", async () => {
	const agentCode = await seedAgent();
	await db
		.insert(dismissedOccupation)
		.values({ id: "left-tambay", value: "tambay lang" });
	await startClient(db, {
		agentCode,
		alias: "Corner uncle",
		occupationOther: "Tambay Lang",
	});

	const sweep = await readOccupationSweep(db);

	expect(sweep.typed.map((row) => row.value)).not.toContain("Tambay Lang");
});

it("carries the unit's own list as the fold destinations, in the order it composed", async () => {
	const sweep = await readOccupationSweep(db);

	expect(sweep.list[0]).toEqual({ id: "doctor", name: "doctor" });
	expect(sweep.list).toContainEqual({ id: "seafarer", name: "seafarer" });
});

it("puts the word most clients typed first, alphabetically where two tie", async () => {
	const agentCode = await seedAgent();
	for (const value of [
		"Welder",
		"Welder",
		"Welder",
		"Barista",
		"Barista",
		"Bagger",
		"Bagger",
	]) {
		await startClient(db, {
			agentCode,
			alias: "Neighbour",
			occupationOther: value,
		});
	}

	const sweep = await readOccupationSweep(db);

	const mine = sweep.typed.filter((row) =>
		["Welder", "Barista", "Bagger"].includes(row.value),
	);
	expect(mine).toEqual([
		{ value: "Welder", clientCount: 3 },
		{ value: "Bagger", clientCount: 2 },
		{ value: "Barista", clientCount: 2 },
	]);
});

it("adds a typed word to the list and moves every client who typed it onto it", async () => {
	const agentCode = await seedAgent();
	const typed = await Promise.all(
		["Baker", "baker"].map((occupationOther) =>
			startClient(db, { agentCode, alias: "Pan de sal", occupationOther }),
		),
	);

	const added = await addTypedOccupation(db, { actor: "um", value: "Baker" });

	expect(added).toEqual({
		ok: true,
		id: expect.any(String),
		movedClientCount: 2,
	});
	if (!added.ok) throw new Error(added.reason);
	// the pair moves in one statement, or the row breaks `client_occupation_from_the_list_or_typed`
	const moved = await db
		.select({
			occupationId: client.occupationId,
			occupationOther: client.occupationOther,
		})
		.from(client)
		.where(
			inArray(
				client.id,
				typed.map((row) => row.id),
			),
		);
	expect(moved).toEqual([
		{ occupationId: added.id, occupationOther: null },
		{ occupationId: added.id, occupationOther: null },
	]);
	const sweep = await readOccupationSweep(db);
	expect(sweep.list).toContainEqual({ id: added.id, name: "Baker" });
	expect(sweep.typed.map((row) => row.value)).not.toContain("Baker");
});

it("refuses an agent seat the add, and answers the unit's staff", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Tita next door",
		occupationOther: "Sari-sari store",
	});

	expect(
		await addTypedOccupation(db, { actor: "agent", value: "Sari-sari store" }),
	).toEqual({ ok: false, reason: "agent_seat" });
	expect(
		await addTypedOccupation(db, { actor: "admin", value: "Sari-sari store" }),
	).toMatchObject({ ok: true });
});

it("refuses an add the list already holds in other capitals, naming the row holding it", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Ate from church",
		occupationOther: "Nurse",
	});

	expect(await addTypedOccupation(db, { actor: "um", value: "Nurse" })).toEqual(
		{
			ok: false,
			reason: "duplicate_name",
			held: { id: "nurse", name: "nurse" },
		},
	);
	// nothing moved, so *Fold in* — the answer she wanted — is still there to press
	const sweep = await readOccupationSweep(db);
	expect(sweep.typed).toContainEqual({ value: "Nurse", clientCount: 1 });
});

it("folds a typed word into an occupation the list holds, and the word leaves the sweep", async () => {
	const agentCode = await seedAgent();
	const typed = await Promise.all(
		["Seaman", "seaman"].map((occupationOther) =>
			startClient(db, { agentCode, alias: "Barkada", occupationOther }),
		),
	);

	const folded = await foldTypedOccupation(db, {
		actor: "um",
		value: "Seaman",
		intoId: "seafarer",
	});

	expect(folded).toEqual({ ok: true, movedClientCount: 2 });
	const moved = await db
		.select({
			occupationId: client.occupationId,
			occupationOther: client.occupationOther,
		})
		.from(client)
		.where(
			inArray(
				client.id,
				typed.map((row) => row.id),
			),
		);
	expect(moved).toEqual([
		{ occupationId: "seafarer", occupationOther: null },
		{ occupationId: "seafarer", occupationOther: null },
	]);
	const sweep = await readOccupationSweep(db);
	expect(sweep.typed.map((row) => row.value)).not.toContain("Seaman");
});

it("refuses a fold into an occupation the list no longer holds", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Kumpare",
		occupationOther: "Tricycle driver",
	});

	expect(
		await foldTypedOccupation(db, {
			actor: "um",
			value: "Tricycle driver",
			intoId: "a-job-she-deleted",
		}),
	).toEqual({ ok: false, reason: "unknown_occupation" });
	// the clients keep what they typed, so the row is still hers to answer
	expect((await readOccupationSweep(db)).typed).toContainEqual({
		value: "Tricycle driver",
		clientCount: 1,
	});
});

it("refuses an agent seat the fold", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Kapitbahay",
		occupationOther: "Barangay tanod",
	});

	expect(
		await foldTypedOccupation(db, {
			actor: "agent",
			value: "Barangay tanod",
			intoId: "police-or-military",
		}),
	).toEqual({ ok: false, reason: "agent_seat" });
});

it("leaves a typed word off the list, and the next agent's capitals do not bring it back", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Tambay sa kanto",
		occupationOther: "Wala pa",
	});

	expect(
		await leaveTypedOccupation(db, { actor: "um", value: "Wala pa" }),
	).toEqual({ ok: true });

	await startClient(db, {
		agentCode,
		alias: "Bunso",
		occupationOther: "WALA PA",
	});
	const sweep = await readOccupationSweep(db);
	expect(sweep.typed.map((row) => row.value)).not.toContain("Wala pa");
	expect(sweep.typed.map((row) => row.value)).not.toContain("WALA PA");
	expect(sweep.list.map((job) => job.name)).not.toContain("Wala pa");
});

it("refuses every answer to a word no client carries any more", async () => {
	const stale = { actor: "um", value: "Astronaut" } as const;

	expect(await addTypedOccupation(db, stale)).toEqual({
		ok: false,
		reason: "value_not_typed",
	});
	expect(
		await foldTypedOccupation(db, { ...stale, intoId: "teacher" }),
	).toEqual({ ok: false, reason: "value_not_typed" });
	expect(await leaveTypedOccupation(db, stale)).toEqual({
		ok: false,
		reason: "value_not_typed",
	});
});

it("refuses every answer to a word already left, the second *Leave* included", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Kaibigan",
		occupationOther: "Bahala na",
	});
	expect(
		await leaveTypedOccupation(db, { actor: "um", value: "Bahala na" }),
	).toEqual({ ok: true });

	// the second press in the next agent's capitals: the dismissal is the value's, folded to case
	const again = { actor: "um", value: "bahala na" } as const;
	expect(await leaveTypedOccupation(db, again)).toEqual({
		ok: false,
		reason: "value_dismissed",
	});
	expect(await addTypedOccupation(db, again)).toEqual({
		ok: false,
		reason: "value_dismissed",
	});
	expect(
		await foldTypedOccupation(db, { ...again, intoId: "teacher" }),
	).toEqual({ ok: false, reason: "value_dismissed" });
});

it("refuses an agent seat the leave", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Tropa",
		occupationOther: "Basta lang",
	});

	expect(
		await leaveTypedOccupation(db, { actor: "agent", value: "Basta lang" }),
	).toEqual({ ok: false, reason: "agent_seat" });
});

it("returns occupations and counts alone, so no read behind the sweep reaches an alias", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Manang sa palengke",
		occupationOther: "Tindera",
		referrerAlias: "Kuya security",
	});

	const sweep = await readOccupationSweep(db);

	// the acceptance line ticket t12 puts on every read here, asserted as the um reads it
	const wire = JSON.stringify(sweep);
	expect(wire).not.toContain("Manang");
	expect(wire).not.toContain("Kuya");
	expect(wire).not.toContain(agentCode);
	const row = sweep.typed.find((one) => one.value === "Tindera");
	expect(row && Object.keys(row).sort()).toEqual(["clientCount", "value"]);
	expect(Object.keys(sweep.list[0] ?? {}).sort()).toEqual(["id", "name"]);
});
