import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthEnv } from "@/auth/env";
import type { EmailMessage } from "@/auth/mailer";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { countedCareerPreview } from "./career-preview";
import {
	addMyRecruit,
	addUnitRecruit,
	linkRecruit,
	readSameAsChoices,
	removeRecruit,
} from "./off-app.server";
import { readRecruit } from "./recruit-record.server";
import { linkRecruitAndEmail } from "./session-email.server";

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
/** terminated before today, so delisted */
const GONE = "71000009";
const asUm = { actor: "um" } as const;

beforeEach(async () => {
	await db.batch([
		db.delete(recruitSessionMember),
		db.delete(recruitSession),
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: DIVINA, name: "ESPINO, DIVINA GRACE" },
		// terminated today: the last day in force, so still listed
		{ agentCode: BEN, name: "LIM, BEN", terminationDate: TODAY },
		{ agentCode: GONE, name: "GO, WALA", terminationDate: "2026-09-01" },
	]);
});

describe("addMyRecruit", () => {
	it("adds a recruit off the app, credited to the agent adding them, signed up today", async () => {
		const added = await addMyRecruit(
			db,
			{ agentCode: DIVINA, name: "Rosa Lim" },
			TODAY,
		);

		expect(added).toEqual({ ok: true, recruitId: expect.any(String) });
		const page = added.ok && (await readRecruit(db, added.recruitId, TODAY));
		expect(page).toMatchObject({
			name: "Rosa Lim",
			email: null,
			onApp: false,
			invitedBy: { agentCode: DIVINA },
			via: "added",
			signedUpOn: TODAY,
		});
	});

	it("refuses a seat with no agent code, which has no recruits to add to", async () => {
		await expect(
			addMyRecruit(db, { agentCode: null, name: "Rosa Lim" }, TODAY),
		).resolves.toEqual({ ok: false, reason: "no_agent_code" });
	});
});

describe("addUnitRecruit", () => {
	it("adds a recruit off the app, credited to the agent picked", async () => {
		const added = await addUnitRecruit(
			db,
			{ ...asUm, name: "Rosa Lim", invitedBy: BEN },
			TODAY,
		);

		const page = added.ok && (await readRecruit(db, added.recruitId, TODAY));
		expect(page).toMatchObject({
			name: "Rosa Lim",
			onApp: false,
			invitedBy: { agentCode: BEN },
			via: "added",
		});
	});

	it("refuses an agent code the unit never carried, one delisted, and an agent's seat", async () => {
		const outcomes = [
			await addUnitRecruit(
				db,
				{ ...asUm, name: "Rosa Lim", invitedBy: "79999999" },
				TODAY,
			),
			await addUnitRecruit(
				db,
				{ ...asUm, name: "Rosa Lim", invitedBy: GONE },
				TODAY,
			),
			await addUnitRecruit(
				db,
				{ actor: "agent", name: "Rosa Lim", invitedBy: DIVINA },
				TODAY,
			),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "unknown_agent" },
			{ ok: false, reason: "delisted_agent" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect(await db.select().from(recruit)).toEqual([]);
	});
});

/** someone not on the app, entered by name */
async function addedByHand(id: string, invitedBy: string, name = id) {
	await db
		.insert(recruit)
		.values({ id, name, invitedBy, via: "added", signedUpOn: "2026-09-01" });
	return id;
}

/** someone who signed up from an agent's link and signed in */
async function signedUp(id: string, invitedBy: string) {
	await db.insert(user).values({
		id: `user-${id}`,
		name: id,
		email: `${id}@example.test`,
		emailVerified: true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id,
		userId: `user-${id}`,
		invitedBy,
		via: "link",
		signedUpOn: "2026-09-10",
	});
	return id;
}

async function inSession(
	id: string,
	itemId: string,
	heldOn: string,
	recruitIds: string[],
) {
	await db
		.insert(recruitSession)
		.values({ id, itemId, heldOn, createdOn: "2026-09-01" });
	await db
		.insert(recruitSessionMember)
		.values(recruitIds.map((recruitId) => ({ sessionId: id, recruitId })));
}

describe("removeRecruit", () => {
	it("removes a recruit added by hand with nothing done, and their place in a session", async () => {
		const rosa = await addedByHand("rosa", DIVINA);
		await inSession(
			"session-preview",
			"career-preview-attended",
			"2026-10-04",
			[rosa],
		);

		const removed = await removeRecruit(db, { ...asUm, recruitId: rosa });

		expect(removed).toEqual({ ok: true });
		expect(await db.select().from(recruit)).toEqual([]);
		expect(await db.select().from(recruitSessionMember)).toEqual([]);
	});

	it("refuses one who signed up, one with a step done, an unknown id and an agent's seat", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await db.insert(recruitItem).values({
			recruitId: rosa,
			itemId: "career-preview-attended",
			doneOn: "2026-09-20",
			via: "table-top",
		});

		const outcomes = [
			await removeRecruit(db, { ...asUm, recruitId: carla }),
			await removeRecruit(db, { ...asUm, recruitId: rosa }),
			await removeRecruit(db, { ...asUm, recruitId: "nobody" }),
			await removeRecruit(db, { actor: "agent", recruitId: rosa }),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "on_app" },
			{ ok: false, reason: "has_progress" },
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect(await db.select({ id: recruit.id }).from(recruit)).toHaveLength(2);
	});
});

describe("readSameAsChoices", () => {
	it("offers a sign-up the records added by hand for the same inviting agent, by name", async () => {
		const carla = await signedUp("carla", DIVINA);
		await addedByHand("rosa", DIVINA, "Rosa Lim");
		await addedByHand("ana", DIVINA, "Ana Cruz");
		await addedByHand("noel", BEN, "Noel Tan");
		await signedUp("paolo", DIVINA);

		expect(await readSameAsChoices(db, carla)).toEqual([
			{ id: "ana", name: "Ana Cruz", signedUpOn: "2026-09-01" },
			{ id: "rosa", name: "Rosa Lim", signedUpOn: "2026-09-01" },
		]);
	});

	it("offers a record added by hand none, and an unknown id none", async () => {
		const rosa = await addedByHand("rosa", DIVINA);
		await addedByHand("ana", DIVINA);

		expect(await readSameAsChoices(db, rosa)).toEqual([]);
		expect(await readSameAsChoices(db, "nobody")).toEqual([]);
	});
});

describe("linkRecruit", () => {
	it("carries the record added by hand onto the sign-up, which survives, and deletes it", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await db
			.update(recruit)
			.set({ examRoute: "ic-online", agentCode: "71009999" })
			.where(eq(recruit.id, rosa));
		await db.insert(recruitItem).values([
			// only rosa's: moves across
			{
				recruitId: rosa,
				itemId: "career-preview-attended",
				doneOn: "2026-09-05",
				via: "table-top",
			},
			// both: rosa's earlier date wins, with its receipt
			{
				recruitId: rosa,
				itemId: "exam-fee",
				doneOn: "2026-09-06",
				receiptNumber: "OR-1",
			},
			{
				recruitId: carla,
				itemId: "exam-fee",
				doneOn: "2026-09-12",
				receiptNumber: "OR-2",
			},
			// both: carla's earlier date stays
			{ recruitId: rosa, itemId: "application-tin", doneOn: "2026-09-20" },
			{ recruitId: carla, itemId: "application-tin", doneOn: "2026-09-11" },
		]);
		await inSession("session-exam", "exam-sitting", "2026-10-09", [
			rosa,
			carla,
		]);
		await inSession("session-ilt", "rop-1-ilt-1", "2026-10-12", [rosa]);

		const linked = await linkRecruit(
			db,
			{
				...asUm,
				signUpId: carla,
				offAppId: rosa,
			},
			TODAY,
		);

		expect(linked).toEqual({ ok: true });
		expect(
			await db.select({ id: recruit.id }).from(recruit).orderBy(recruit.id),
		).toEqual([{ id: carla }]);
		expect(
			await db
				.select({
					itemId: recruitItem.itemId,
					doneOn: recruitItem.doneOn,
					receiptNumber: recruitItem.receiptNumber,
					via: recruitItem.via,
				})
				.from(recruitItem)
				.where(eq(recruitItem.recruitId, carla))
				.orderBy(recruitItem.itemId),
		).toEqual([
			{
				itemId: "application-tin",
				doneOn: "2026-09-11",
				receiptNumber: null,
				via: null,
			},
			{
				itemId: "career-preview-attended",
				doneOn: "2026-09-05",
				receiptNumber: null,
				via: "table-top",
			},
			{
				itemId: "exam-fee",
				doneOn: "2026-09-06",
				receiptNumber: "OR-1",
				via: null,
			},
		]);
		expect(
			await db
				.select()
				.from(recruitSessionMember)
				.orderBy(recruitSessionMember.sessionId),
		).toEqual([
			{ sessionId: "session-exam", recruitId: carla },
			{ sessionId: "session-ilt", recruitId: carla },
		]);
		expect(await readRecruit(db, carla, TODAY)).toMatchObject({
			name: "carla",
			onApp: true,
			examRoute: "ic-online",
			agentCode: "71009999",
		});
	});

	it("counts a table top logged before sign-up once it is linked to a signed-in recruit", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await db.insert(recruitItem).values({
			recruitId: rosa,
			itemId: "career-preview-attended",
			doneOn: "2026-09-05",
			via: "table-top",
		});
		const counted = async () =>
			(
				await db
					.select({ count: count() })
					.from(recruitItem)
					.innerJoin(recruit, eq(recruit.id, recruitItem.recruitId))
					.leftJoin(user, eq(user.id, recruit.userId))
					.where(countedCareerPreview)
			)[0]?.count;
		expect(await counted()).toBe(0);

		await linkRecruit(db, { ...asUm, signUpId: carla, offAppId: rosa }, TODAY);

		expect(await counted()).toBe(1);
	});

	it("keeps the sign-up's upcoming session on an item over the one added by hand's, and moves a past one", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await inSession("preview-carla", "career-preview-attended", "2026-10-04", [
			carla,
		]);
		await inSession("preview-rosa", "career-preview-attended", TODAY, [rosa]);
		await inSession("preview-past", "career-preview-attended", "2026-09-20", [
			rosa,
		]);
		await inSession("exam-rosa", "exam-sitting", "2026-10-09", [rosa]);

		await linkRecruit(db, { ...asUm, signUpId: carla, offAppId: rosa }, TODAY);

		expect(
			await db
				.select({ sessionId: recruitSessionMember.sessionId })
				.from(recruitSessionMember)
				.where(eq(recruitSessionMember.recruitId, carla))
				.orderBy(recruitSessionMember.sessionId),
		).toEqual([
			{ sessionId: "exam-rosa" },
			{ sessionId: "preview-carla" },
			{ sessionId: "preview-past" },
		]);
		expect(await db.select().from(recruitSession)).toHaveLength(4);
	});

	it("keeps the sign-up's own route and code over the record added by hand's", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await db
			.update(recruit)
			.set({ examRoute: "iiap-online-trad" })
			.where(eq(recruit.id, carla));
		await db
			.update(recruit)
			.set({ examRoute: "ic-online" })
			.where(eq(recruit.id, rosa));

		await linkRecruit(db, { ...asUm, signUpId: carla, offAppId: rosa }, TODAY);

		expect((await readRecruit(db, carla, TODAY))?.examRoute).toBe(
			"iiap-online-trad",
		);
	});

	it("refuses another agent's record, a sign-up off the app, a record on it, and an agent's seat", async () => {
		const carla = await signedUp("carla", DIVINA);
		const paolo = await signedUp("paolo", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		const ana = await addedByHand("ana", DIVINA);
		const noel = await addedByHand("noel", BEN);

		const outcomes = [
			await linkRecruit(
				db,
				{ ...asUm, signUpId: carla, offAppId: noel },
				TODAY,
			),
			await linkRecruit(db, { ...asUm, signUpId: ana, offAppId: rosa }, TODAY),
			await linkRecruit(
				db,
				{ ...asUm, signUpId: carla, offAppId: paolo },
				TODAY,
			),
			await linkRecruit(
				db,
				{ ...asUm, signUpId: carla, offAppId: "nobody" },
				TODAY,
			),
			await linkRecruit(
				db,
				{
					actor: "agent",
					signUpId: carla,
					offAppId: rosa,
				},
				TODAY,
			),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "different_inviter" },
			{ ok: false, reason: "sign_up_off_app" },
			{ ok: false, reason: "not_off_app" },
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect(await db.select({ id: recruit.id }).from(recruit)).toHaveLength(5);
	});
});

describe("linkRecruitAndEmail", () => {
	let outbox: EmailMessage[];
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

	beforeEach(() => {
		outbox = [];
	});

	it("invites the sign-up to an upcoming career preview the record added by hand was down for", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await inSession("preview-ahead", "career-preview-attended", "2026-10-03", [
			rosa,
		]);
		await inSession("preview-past", "career-preview-attended", "2026-09-20", [
			rosa,
		]);
		await inSession("exam-ahead", "exam-sitting", "2026-10-09", [rosa]);

		const linked = await linkRecruitAndEmail(
			deps(),
			{ ...asUm, signUpId: carla, offAppId: rosa },
			TODAY,
		);

		expect(linked).toEqual({ ok: true });
		expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
			["carla@example.test", "Career preview: Saturday 3 October"],
		]);
	});

	it("invites nobody when the sign-up keeps their own booking, has never signed in, or the link is refused", async () => {
		const carla = await signedUp("carla", DIVINA);
		const rosa = await addedByHand("rosa", DIVINA);
		await inSession("preview-carla", "career-preview-attended", "2026-10-04", [
			carla,
		]);
		await inSession("preview-rosa", "career-preview-attended", "2026-10-03", [
			rosa,
		]);
		const paolo = await signedUp("paolo", DIVINA);
		await db
			.update(user)
			.set({ emailVerified: false })
			.where(eq(user.id, "user-paolo"));
		const ana = await addedByHand("ana", DIVINA);
		await inSession("preview-ana", "career-preview-attended", "2026-10-05", [
			ana,
		]);

		const outcomes = [
			await linkRecruitAndEmail(
				deps(),
				{ ...asUm, signUpId: carla, offAppId: rosa },
				TODAY,
			),
			await linkRecruitAndEmail(
				deps(),
				{ ...asUm, signUpId: paolo, offAppId: ana },
				TODAY,
			),
			await linkRecruitAndEmail(
				deps(),
				{ actor: "agent", signUpId: carla, offAppId: "nobody" },
				TODAY,
			),
		];

		expect(outcomes).toEqual([
			{ ok: true },
			{ ok: true },
			{ ok: false, reason: "agent_seat" },
		]);
		expect(outbox).toEqual([]);
	});
});
