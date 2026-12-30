import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { AuthEnv } from "@/auth/env";
import type { EmailMessage } from "@/auth/mailer";
import { createDb, type Db } from "@/db/client";
import { agent, recruit, recruitItem, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { tickRecruitItemAndEmail } from "./step-email.server";

/** one d1 for the file, with the board's 25 seeded journey items; every recruit is wiped between tests */
let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const DIVINA = "71000001";
const TODAY = "2026-04-20";
const ORIGIN = "https://pru.example.com";
const CARLA = "recruit-carla";

let outbox: EmailMessage[];

beforeEach(async () => {
	outbox = [];
	await db.batch([
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values({
		agentCode: DIVINA,
		name: "ESPINO, DIVINA GRACE",
	});
	await db.insert(user).values({
		id: "user-carla",
		name: "Carla Sison",
		email: "carla.sison@example.test",
		emailVerified: true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id: CARLA,
		userId: "user-carla",
		invitedBy: DIVINA,
		via: "link",
		signedUpOn: "2026-03-02",
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

const deps = () => ({
	db,
	env: {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: ORIGIN,
	} satisfies AuthEnv,
	mailer: async (message: EmailMessage) => {
		outbox.push(message);
	},
});

async function ticked(itemIds: string[]) {
	for (const itemId of itemIds) {
		await db
			.insert(recruitItem)
			.values({ recruitId: CARLA, itemId, doneOn: "2026-04-02" });
	}
}

const APPLICATION_BUT_SSS = [
	"application-e-licensing-form",
	"application-valid-id",
	"application-tin",
];

/** every exam item but the last, on the full list no route named yet owes */
const EXAM_BUT_RESULTS = [
	"exam-registration-form",
	"exam-valid-id",
	"exam-atd-form",
	"exam-form-0930-photo-signature",
	"exam-photo",
	"exam-pru-review-certificate",
	"exam-iiap-registration-file",
	"exam-official-receipt",
	"exam-fee",
	"exam-registered",
	"exam-sitting",
];

const tick = (itemId: string) =>
	tickRecruitItemAndEmail(
		deps(),
		{ actor: "admin", recruitId: CARLA, itemId },
		TODAY,
	);

describe("tickRecruitItemAndEmail", () => {
	it("emails the recruit once when a tick completes a group, naming it, what is next and their page", async () => {
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);

		const result = await tick("application-sss");

		expect(result).toEqual({ ok: true, completedGroup: "application" });
		expect(outbox).toHaveLength(1);
		const [sent] = outbox;
		expect(sent?.to).toBe("carla.sison@example.test");
		expect(sent?.subject).toBe("Your Application step is done");
		expect(sent?.text).toContain("Next: Registration form, in Exam.");
		expect(sent?.text).toContain(`${ORIGIN}/recruit`);
	});

	it("sends nothing for a tick that leaves its group short", async () => {
		await ticked(["career-preview-attended"]);

		const result = await tick("application-tin");

		expect(result).toEqual({ ok: true, completedGroup: null });
		expect(outbox).toEqual([]);
	});

	it("sends nothing for a correction to the item that completed the group", async () => {
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);
		await tick("application-sss");

		const corrected = await tickRecruitItemAndEmail(
			deps(),
			{
				actor: "admin",
				recruitId: CARLA,
				itemId: "application-sss",
				doneOn: "2026-04-19",
			},
			TODAY,
		);

		expect(corrected).toEqual({ ok: true, completedGroup: null });
		expect(outbox).toHaveLength(1);
	});

	it("sends one email for a double-pressed tick", async () => {
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);

		await Promise.all([tick("application-sss"), tick("application-sss")]);

		expect(outbox.map((sent) => sent.subject)).toEqual([
			"Your Application step is done",
		]);
	});

	it("sends nothing to a recruit who has never signed in, and the tick still lands", async () => {
		await db
			.update(user)
			.set({ emailVerified: false })
			.where(eq(user.id, "user-carla"));
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);

		const result = await tick("application-sss");

		expect(result).toEqual({ ok: true, completedGroup: "application" });
		expect(outbox).toEqual([]);
	});

	it("words a payment next as due, with no amount and no way to pay", async () => {
		await ticked([
			"career-preview-attended",
			...APPLICATION_BUT_SSS,
			"application-sss",
			...EXAM_BUT_RESULTS,
		]);

		await tick("exam-results");

		const [sent] = outbox;
		expect(sent?.subject).toBe("Your Exam step is done");
		expect(sent?.text).toContain("Next: the MTM debriefing fee is due.");
		for (const said of [sent?.subject, sent?.text, sent?.html]) {
			expect(said).not.toMatch(
				/₱|\bphp\b|\d[\d,.]*\s*(pesos?|php)\b|\b(gcash|maya|bpi|bdo|bank|via|transfer)\b/i,
			);
		}
	});

	it("keeps the tick when the send fails, and logs it", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);

		const result = await tickRecruitItemAndEmail(
			{
				...deps(),
				mailer: async () => {
					throw new Error("smtp refused");
				},
			},
			{ actor: "admin", recruitId: CARLA, itemId: "application-sss" },
			TODAY,
		);

		expect(result).toEqual({ ok: true, completedGroup: "application" });
		expect(logged).toHaveBeenCalledWith(
			"email not sent: step done",
			expect.any(Error),
		);
	});

	it("hands the send to waitUntil, so the tick answers without waiting on smtp", async () => {
		await ticked(["career-preview-attended", ...APPLICATION_BUT_SSS]);
		const kept: Promise<unknown>[] = [];

		await tickRecruitItemAndEmail(
			{ ...deps(), waitUntil: (promise) => kept.push(promise) },
			{ actor: "admin", recruitId: CARLA, itemId: "application-sss" },
			TODAY,
		);
		await Promise.all(kept);

		expect(kept).toHaveLength(1);
		expect(outbox).toHaveLength(1);
	});
});
