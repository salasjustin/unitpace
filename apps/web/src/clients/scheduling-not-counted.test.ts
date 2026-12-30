import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	adjustApproaches,
	readActivityWindow,
} from "@/activity/activity.server";
import { readHomeAs } from "@/agent/agent-reads.server";
import { createDb, type Db } from "@/db/client";
import { activity, agent, client, user } from "@/db/schema";
import { readSalesTab } from "@/home/activities.server";
import { startD1 } from "@/testing/d1";
import { moveClient, startClientAs } from "./clients.server";

/**
 * ticket t5: *Schedule an appointment* is no funnel stage, no figure on Activities' Sales tab, and nothing a
 * challenge row can be based on (plan/activity-build/brief.md §Decisions resolved). scheduling sets
 * a column on `client` and writes no `activity` row, so this file passes by construction today —
 * what it is here for is to go red the day someone makes scheduling a stage.
 *
 * the reads below are the real ones the screens make, never a comment about them, and each test
 * carries the control that proves its read is live: a presentation moves the record and the um's
 * funnel. a silence over reads that never move would prove nothing.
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

const TODAY = "2026-09-21";
const ANA = "71000001";
const WINDOW = { start: "2026-09-01", end: TODAY };

/** ana, in service */
beforeEach(async () => {
	await db.batch([
		db.delete(activity),
		db.delete(client),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values({ agentCode: ANA, appointmentDate: null });
	await db.insert(user).values({
		id: `seat-${ANA}`,
		name: "CRUZ, ANA",
		email: `${ANA}@example.com`,
		role: "agent",
		status: "active",
		agentCode: ANA,
	});
});

/** every read a scheduled client could reach: the record, the agent's screen, the um's */
async function everythingCounted() {
	const [record, home, sales] = await Promise.all([
		readActivityWindow(db, ANA, WINDOW),
		readHomeAs(db, { agentCode: ANA }, TODAY),
		readSalesTab(db, { scope: "month", date: TODAY }),
	]);
	return { record, home, sales };
}

/** two approaches of ana's own, so the um's funnel carries a figure that could move */
const seedApproaches = () =>
	adjustApproaches(db, ANA, { date: TODAY, deltas: { plain: 2 } }, TODAY);

async function schedule(alias: string) {
	const started = await startClientAs(
		db,
		{ agentCode: ANA },
		{ alias, scheduledOn: "2026-09-30" },
	);
	if (!started.ok) throw new Error(`the client was refused: ${started.reason}`);
	return started.id;
}

it("moves no funnel read and no um figure when a client is scheduled", async () => {
	await seedApproaches();
	const before = await everythingCounted();
	// the reads carry figures that could move, so their standing still below is the scheduling
	expect(before.sales.funnel.map((step) => step.count)).toEqual([
		2, 0, 0, 0, 0,
	]);

	await schedule("Doc from the gym");

	expect(await everythingCounted()).toEqual(before);
});

it("moves the record once that client is presented, so the record read is live", async () => {
	const clientId = await schedule("Teacher Ana");
	const before = await everythingCounted();

	const moved = await moveClient(
		db,
		{ agentCode: ANA, clientId, step: "presented", date: TODAY },
		TODAY,
	);
	if (!moved.ok) throw new Error(`the move was refused: ${moved.reason}`);
	const after = await everythingCounted();

	expect(before.record).toEqual([]);
	expect(after.record).toEqual([
		expect.objectContaining({ funnelStep: "presented", clientId }),
	]);
	// the um's funnel reads that same record, so the presentation lands on its second card
	expect(before.sales.funnel[1]?.count).toBe(0);
	expect(after.sales.funnel[1]?.count).toBe(1);
});
