import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	writeActivities,
} from "@/activity/activity.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	type ClientWarmth,
	client,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { readClientMix } from "./client-mix.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const MIA = "70106992";
const ENRICO = "70106993";

const SEPTEMBER = { start: "2026-09-01", end: "2026-09-30" };

beforeEach(async () => {
	await db.batch([
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(client),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: MIA, name: "TAN, MIA" },
		{ agentCode: ENRICO, name: "BACANI, ENRICO" },
	]);
});

let clients = 0;

/** one client of mia's, or the agent's named, with the steps they reached logged against them */
async function seedClient(details: {
	agentCode?: string;
	warmth?: ClientWarmth;
	occupationId?: string;
	occupationOther?: string;
	steps?: Array<"presented" | "closed" | "submitted">;
	/** the day every step is logged on */
	date?: string;
}) {
	const id = `client-${++clients}`;
	await db.insert(client).values({
		id,
		agentCode: details.agentCode ?? MIA,
		alias: `Alias ${clients}`,
		warmth: details.warmth ?? null,
		occupationId: details.occupationId ?? null,
		occupationOther: details.occupationOther ?? null,
	});
	for (const step of details.steps ?? []) {
		const draft: ActivityDraft = {
			agentCode: details.agentCode ?? MIA,
			date: details.date ?? "2026-09-12",
			recordedBy: "client_move",
			what: { funnelStep: step, clientId: id },
		};
		await writeActivities(db, [activityWriteFor(draft)]);
	}
	return id;
}

it("splits how far clients got by how they arrived", async () => {
	await seedClient({ warmth: "warm", steps: ["presented", "closed"] });
	await seedClient({ warmth: "warm", steps: ["presented"] });
	await seedClient({ warmth: "cold", steps: ["presented"] });
	await seedClient({ steps: ["presented", "closed"] });

	const mix = await readClientMix(db, SEPTEMBER);

	expect(mix.warmth).toEqual([
		{ warmth: "warm", clients: 2, closed: 1, closeRate: 50 },
		{ warmth: "cold", clients: 1, closed: 0, closeRate: 0 },
	]);
	// the two rates above are over the clients whose agent said, and this is the rest
	expect(mix.noWarmth).toBe(1);
});

it("counts no client who is only booked, on either card", async () => {
	await seedClient({ warmth: "cold", occupationId: "doctor" });

	const mix = await readClientMix(db, SEPTEMBER);

	// scheduling is no stage and moves no um figure (ticket t5)
	expect(mix.warmth[1]?.clients).toBe(0);
	expect(mix.occupations).toEqual([]);
	expect(mix.noWarmth).toBe(0);
});

it("counts a client who got past closed among the closed, whatever order the steps were logged in", async () => {
	// submitted with no close behind it: the agent pressed Submit, and they are past closed either way
	await seedClient({ warmth: "warm", steps: ["submitted"] });
	await seedClient({ warmth: "warm", steps: ["closed", "presented"] });

	const mix = await readClientMix(db, SEPTEMBER);

	expect(mix.warmth[0]).toEqual({
		warmth: "warm",
		clients: 2,
		closed: 2,
		closeRate: 100,
	});
});

it("reads no rate for a side nobody arrived from", async () => {
	await seedClient({ warmth: "warm", steps: ["presented"] });

	const mix = await readClientMix(db, SEPTEMBER);

	expect(mix.warmth[1]).toEqual({
		warmth: "cold",
		clients: 0,
		closed: 0,
		closeRate: null,
	});
});

it("counts clients per occupation, the word their record reads and the unrecorded last", async () => {
	await seedClient({ occupationId: "teacher", steps: ["presented", "closed"] });
	await seedClient({ occupationId: "teacher", steps: ["presented"] });
	await seedClient({ occupationId: "doctor", steps: ["presented"] });
	await seedClient({ occupationOther: "tambay", steps: ["presented"] });
	await seedClient({ steps: ["presented"] });

	const mix = await readClientMix(db, SEPTEMBER);

	expect(mix.occupations).toEqual([
		{ occupation: "teacher", clients: 2, closed: 1 },
		{ occupation: "doctor", clients: 1, closed: 0 },
		// typed under *Other*, in the agent's own words
		{ occupation: "tambay", clients: 1, closed: 0 },
		{ occupation: null, clients: 1, closed: 0 },
	]);
});

it("counts only the steps logged inside the span", async () => {
	await seedClient({
		warmth: "warm",
		steps: ["presented"],
		date: "2026-08-31",
	});
	await seedClient({
		warmth: "warm",
		steps: ["presented"],
		date: "2026-09-01",
	});
	const closedLater = await seedClient({
		warmth: "warm",
		steps: ["presented"],
		date: "2026-09-30",
	});
	await writeActivities(db, [
		activityWriteFor({
			agentCode: MIA,
			date: "2026-10-01",
			recordedBy: "client_move",
			what: { funnelStep: "closed", clientId: closedLater },
		}),
	]);

	const mix = await readClientMix(db, SEPTEMBER);

	// august's client is no part of september, and october's close is no september close
	expect(mix.warmth[0]).toEqual({
		warmth: "warm",
		clients: 2,
		closed: 0,
		closeRate: 0,
	});
});

it("narrowed to an agent, counts only that agent's clients and still hands back no alias", async () => {
	await seedClient({
		warmth: "warm",
		occupationId: "doctor",
		steps: ["closed"],
	});
	await seedClient({
		agentCode: ENRICO,
		warmth: "cold",
		occupationId: "teacher",
		steps: ["presented"],
	});

	const mix = await readClientMix(db, SEPTEMBER, MIA);

	expect(mix.warmth).toEqual([
		{ warmth: "warm", clients: 1, closed: 1, closeRate: 100 },
		{ warmth: "cold", clients: 0, closed: 0, closeRate: null },
	]);
	expect(mix.occupations).toEqual([
		{ occupation: "doctor", clients: 1, closed: 1 },
	]);
	const handedBack = JSON.stringify(mix);
	expect(handedBack).not.toMatch(/Alias|client-|70106992/);
});
