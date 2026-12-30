import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthEnv } from "@/auth/env";
import type { EmailMessage } from "@/auth/mailer";
import { createDb, type Db } from "@/db/client";
import { agent, recruit, recruitItem, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { logTableTopAndEmail } from "./step-email.server";

/** one d1 for the file, with the board's seeded journey items; every recruit is wiped between tests */
let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const TODAY = "2026-09-27";
const DIVINA = "71000001";
const BEN = "71000003";

let outbox: EmailMessage[];

beforeEach(async () => {
	outbox = [];
	await db.batch([
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: DIVINA, name: "ESPINO, DIVINA GRACE" },
		{ agentCode: BEN, name: "LIM, BEN" },
	]);
	await db.insert(user).values({
		id: "user-carla",
		name: "Carla Sison",
		email: "carla.sison@example.test",
		emailVerified: true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values([
		{
			id: "carla",
			userId: "user-carla",
			invitedBy: DIVINA,
			via: "link",
			signedUpOn: "2026-09-02",
		},
		{
			id: "rosa",
			name: "Rosa Lim",
			invitedBy: DIVINA,
			via: "added",
			signedUpOn: "2026-09-10",
		},
	]);
});

const deps = () => ({
	db,
	env: {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: "https://pru.example.com",
	} satisfies AuthEnv,
	mailer: async (message: EmailMessage) => {
		outbox.push(message);
	},
});

const careerPreviewOf = async (recruitId: string) =>
	db
		.select({ doneOn: recruitItem.doneOn, via: recruitItem.via })
		.from(recruitItem)
		.where(eq(recruitItem.recruitId, recruitId));

describe("logTableTopAndEmail", () => {
	it("ticks the career preview by table top on the day given, which closes its step", async () => {
		const logged = await logTableTopAndEmail(
			deps(),
			{ agentCode: DIVINA, recruitId: "rosa", doneOn: "2026-09-26" },
			TODAY,
		);

		expect(logged).toEqual({ ok: true, completedGroup: "career-preview" });
		expect(await careerPreviewOf("rosa")).toEqual([
			{ doneOn: "2026-09-26", via: "table-top" },
		]);
	});

	it("emails a signed-in recruit the step done, and a recruit off the app nothing", async () => {
		const table = { agentCode: DIVINA, doneOn: TODAY };
		await logTableTopAndEmail(deps(), { ...table, recruitId: "rosa" }, TODAY);
		expect(outbox).toEqual([]);

		await logTableTopAndEmail(deps(), { ...table, recruitId: "carla" }, TODAY);
		expect(outbox.map((message) => message.to)).toEqual([
			"carla.sison@example.test",
		]);
	});

	it("refuses another agent's recruit, a day ahead of today or in a closed month, one already through, and a seat with no code", async () => {
		await db.insert(recruitItem).values({
			recruitId: "carla",
			itemId: "career-preview-attended",
			doneOn: "2026-09-20",
			via: "session",
		});
		const log = (fields: {
			agentCode: string | null;
			recruitId: string;
			doneOn: string;
		}) => logTableTopAndEmail(deps(), fields, TODAY);

		const outcomes = [
			await log({ agentCode: BEN, recruitId: "rosa", doneOn: TODAY }),
			await log({ agentCode: DIVINA, recruitId: "rosa", doneOn: "2026-09-28" }),
			await log({ agentCode: DIVINA, recruitId: "rosa", doneOn: "2026-08-31" }),
			await log({ agentCode: DIVINA, recruitId: "carla", doneOn: TODAY }),
			await log({ agentCode: null, recruitId: "rosa", doneOn: TODAY }),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "future_day" },
			{ ok: false, reason: "month_closed" },
			{ ok: false, reason: "already_done" },
			{ ok: false, reason: "no_agent_code" },
		]);
		expect(await careerPreviewOf("rosa")).toEqual([]);
		expect(await careerPreviewOf("carla")).toEqual([
			{ doneOn: "2026-09-20", via: "session" },
		]);
		expect(outbox).toEqual([]);
	});
});
