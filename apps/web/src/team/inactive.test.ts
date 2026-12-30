import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, user } from "@/db/schema";
import { rosterRows } from "@/home/unit-activity.server";
import { startD1 } from "@/testing/d1";
import { setInactive } from "./inactive.server";
import {
	countBelow,
	findMember,
	inactiveList,
	inForce,
	withoutInactive,
} from "./members";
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

beforeEach(async () => {
	await db.batch([db.delete(user), db.delete(agent)]);
});

const TODAY = "2026-12-06";
const UM = "70100000";
const TERESITA = "70100002";
const KARINA = "70100005";
const MIA = "70100009";

let seq = 0;

async function seedSeat(
	name: string,
	agentCode: string,
	over: {
		reportsTo?: string;
		role?: "um" | "agent";
		terminationDate?: string;
	} = {},
) {
	seq += 1;
	await db.insert(agent).values({
		agentCode,
		reportsTo: null,
		terminationDate: over.terminationDate ?? null,
		appointmentDate: "2020-01-01",
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name,
		email: `seat${seq}@example.test`,
		role: over.role ?? "agent",
		status: "active",
		agentCode,
	});
	if (over.reportsTo) {
		await db
			.update(agent)
			.set({ reportsTo: over.reportsTo })
			.where(eq(agent.agentCode, agentCode));
	}
}

/** Teresita heads Karina, who heads Mia: the middle of a line is the one who goes inactive */
async function seedLine() {
	await seedSeat("Unit Manager", UM, { role: "um" });
	await seedSeat("Teresita", TERESITA);
	await seedSeat("Karina", KARINA, { reportsTo: TERESITA });
	await seedSeat("Mia", MIA, { reportsTo: KARINA });
}

it("records the day an agent was tagged and clears it when the tag comes off", async () => {
	await seedLine();

	await expect(
		setInactive(db, { agentCode: KARINA, inactive: true }, TODAY),
	).resolves.toEqual({ ok: true, inactiveSince: TODAY });
	let team = await readUnitTeam(db, TODAY);
	expect(findMember(team.directs, KARINA)?.inactiveSince).toBe(TODAY);

	await expect(
		setInactive(db, { agentCode: KARINA, inactive: false }, TODAY),
	).resolves.toEqual({ ok: true, inactiveSince: null });
	team = await readUnitTeam(db, TODAY);
	expect(findMember(team.directs, KARINA)?.inactiveSince).toBeNull();
});

it("keeps the first day when an agent already tagged is tagged again", async () => {
	await seedLine();
	await setInactive(db, { agentCode: KARINA, inactive: true }, "2026-11-20");

	await expect(
		setInactive(db, { agentCode: KARINA, inactive: true }, TODAY),
	).resolves.toEqual({ ok: true, inactiveSince: "2026-11-20" });
});

it("takes an inactive agent out of manpower and hands their directs to their upline", async () => {
	await seedLine();
	const before = await readUnitTeam(db, TODAY);
	const teresita = findMember(before.directs, TERESITA);
	expect(teresita && countBelow(teresita)).toBe(2);

	await setInactive(db, { agentCode: KARINA, inactive: true }, TODAY);
	const team = await readUnitTeam(db, TODAY);

	// the tree as the table draws it: Karina is off it, Mia sits under Teresita
	const tree = withoutInactive(team.directs);
	expect(tree.map((m) => m.name)).toEqual(["Teresita"]);
	expect(tree[0]?.directs.map((m) => m.name)).toEqual(["Mia"]);
	expect(tree[0] && countBelow(tree[0])).toBe(1);
	// the same for every count that reads the team as active
	expect(inForce(team.directs)[0]?.directs.map((m) => m.name)).toEqual(["Mia"]);
	expect(inactiveList(team.directs).map((m) => m.name)).toEqual(["Karina"]);
	// nothing was deleted or terminated, and the seat is as it was
	const [row] = await db
		.select({ status: user.status, terminationDate: agent.terminationDate })
		.from(user)
		.innerJoin(agent, eq(agent.agentCode, user.agentCode))
		.where(eq(user.agentCode, KARINA));
	expect(row).toEqual({ status: "active", terminationDate: null });
});

it("brings an agent and their manpower back when the tag comes off", async () => {
	await seedLine();
	await setInactive(db, { agentCode: KARINA, inactive: true }, TODAY);
	await setInactive(db, { agentCode: KARINA, inactive: false }, TODAY);

	const team = await readUnitTeam(db, TODAY);

	expect(withoutInactive(team.directs)[0]?.directs.map((m) => m.name)).toEqual([
		"Karina",
	]);
	const teresita = findMember(team.directs, TERESITA);
	expect(teresita && countBelow(teresita)).toBe(2);
	expect(inactiveList(team.directs)).toEqual([]);
});

it("lists the newest tag first", async () => {
	await seedLine();
	await setInactive(db, { agentCode: MIA, inactive: true }, "2026-11-01");
	await setInactive(db, { agentCode: TERESITA, inactive: true }, "2026-12-01");

	const team = await readUnitTeam(db, TODAY);

	expect(inactiveList(team.directs).map((m) => m.name)).toEqual([
		"Teresita",
		"Mia",
	]);
});

it("refuses a delisted agent, the um and a code nobody carries", async () => {
	await seedLine();
	await seedSeat("Nina", "70100008", { terminationDate: "2026-12-01" });

	await expect(
		setInactive(db, { agentCode: "70100008", inactive: true }, TODAY),
	).resolves.toEqual({ ok: false, reason: "delisted_agent" });
	await expect(
		setInactive(db, { agentCode: UM, inactive: true }, TODAY),
	).resolves.toEqual({ ok: false, reason: "unknown_agent" });
	await expect(
		setInactive(db, { agentCode: "70199999", inactive: true }, TODAY),
	).resolves.toEqual({ ok: false, reason: "unknown_agent" });
});

it("tags an agent whose termination date is today, their last day in force", async () => {
	await seedLine();
	await seedSeat("Nina", "70100008", { terminationDate: TODAY });

	await expect(
		setInactive(db, { agentCode: "70100008", inactive: true }, TODAY),
	).resolves.toEqual({ ok: true, inactiveSince: TODAY });
	const [row] = await db
		.select({ inactiveSince: agent.inactiveSince })
		.from(agent)
		.where(eq(agent.agentCode, "70100008"));
	expect(row).toEqual({ inactiveSince: TODAY });
});

it("drops an inactive agent from the active roster from the day of the tag, and only from then", async () => {
	await seedLine();
	await setInactive(db, { agentCode: KARINA, inactive: true }, "2026-12-03");
	const codes = async (start: string, end: string) =>
		(await rosterRows(db, { start, end }))
			.map((row) => row.agentCode)
			.sort((a, b) => {
				const sa = String(a);
				const sb = String(b);
				return sa < sb ? -1 : sa > sb ? 1 : 0;
			});

	// a window reaching back before the tag still carries them: past production stays
	expect(await codes("2026-12-01", "2026-12-06")).toContain(KARINA);
	// the day before the tag is the last day they count
	expect(await codes("2026-12-02", "2026-12-02")).toContain(KARINA);
	// from the tag on they are off the roster every ranking and denominator reads
	expect(await codes("2026-12-03", "2026-12-06")).not.toContain(KARINA);
	expect(await codes("2026-12-03", "2026-12-06")).toEqual(
		[UM, TERESITA, MIA].sort(),
	);

	await setInactive(db, { agentCode: KARINA, inactive: false }, TODAY);
	expect(await codes("2026-12-03", "2026-12-06")).toContain(KARINA);
});

it("ends service on the earlier of a later termination and the day before the tag", async () => {
	await seedLine();
	await db
		.update(agent)
		.set({ terminationDate: "2026-12-20" })
		.where(eq(agent.agentCode, KARINA));
	await setInactive(db, { agentCode: KARINA, inactive: true }, "2026-12-03");
	const end = async () =>
		(await rosterRows(db, { start: "2026-12-01", end: "2026-12-31" })).find(
			(row) => row.agentCode === KARINA,
		)?.terminationDate;

	// the tag comes first: the day before it, not the termination date
	expect(await end()).toBe("2026-12-02");

	// a termination before the tag is the earlier end, whatever the tag says
	await db
		.update(agent)
		.set({ terminationDate: "2026-12-01", inactiveSince: "2026-12-10" })
		.where(eq(agent.agentCode, KARINA));
	expect(await end()).toBe("2026-12-01");
});

it("is off the roster for a window of the tag day alone, and on it the day before", async () => {
	await seedLine();
	await setInactive(db, { agentCode: KARINA, inactive: true }, "2026-12-03");
	const on = async (day: string) =>
		(await rosterRows(db, { start: day, end: day })).some(
			(row) => row.agentCode === KARINA,
		);

	expect(await on("2026-12-02")).toBe(true);
	expect(await on("2026-12-03")).toBe(false);
});
