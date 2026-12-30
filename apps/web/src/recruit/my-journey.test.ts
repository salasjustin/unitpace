import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
import { readMyJourney } from "./my-journey.server";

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
const TODAY = "2026-09-25";

beforeEach(async () => {
	await db.batch([
		db.delete(recruitSessionMember),
		db.delete(recruitSession),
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
		id: "seat-divina",
		name: "Divina Grace Espino",
		email: "divina@unit.test",
		emailVerified: true,
		role: "agent",
		status: "active",
		agentCode: DIVINA,
	});
});

/** a recruit signed up from divina's link; answers their sign-in's user id, the read's key */
async function signedUp(name: string) {
	const userId = `user-${name}`;
	await db.insert(user).values({
		id: userId,
		name,
		email: `${name.toLowerCase().replace(/ /g, ".")}@example.test`,
		emailVerified: true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id: `recruit-${name}`,
		userId,
		invitedBy: DIVINA,
		via: "link",
		facebook: `fb.com/${name}`,
		signedUpOn: "2026-03-02",
	});
	return { userId, recruitId: `recruit-${name}` };
}

/** a session laid down directly, with the recruits in its batch */
async function inSession(
	id: string,
	itemId: string,
	heldOn: string,
	place: string | null,
	recruitIds: string[],
	at: { startsAt?: string; meetingLink?: string } = {},
) {
	await db
		.insert(recruitSession)
		.values({ id, itemId, heldOn, place, ...at, createdOn: "2026-09-20" });
	await db
		.insert(recruitSessionMember)
		.values(recruitIds.map((recruitId) => ({ sessionId: id, recruitId })));
}

/** progress laid down directly, each item with its own manila day */
async function ticked(recruitId: string, days: Record<string, string>) {
	for (const [itemId, doneOn] of Object.entries(days)) {
		await db.insert(recruitItem).values({ recruitId, itemId, doneOn });
	}
}

const APPLICATION = {
	"application-e-licensing-form": "2026-04-02",
	"application-valid-id": "2026-04-04",
	"application-tin": "2026-04-04",
	"application-sss": "2026-04-06",
};

/** every item through btc on an iiap route's full list, which no route named yet owes */
const THROUGH_BTC = {
	"career-preview-attended": "2026-03-28",
	...APPLICATION,
	"exam-registration-form": "2026-04-10",
	"exam-valid-id": "2026-04-10",
	"exam-atd-form": "2026-04-11",
	"exam-form-0930-photo-signature": "2026-04-11",
	"exam-photo": "2026-04-11",
	"exam-pru-review-certificate": "2026-04-12",
	"exam-iiap-registration-file": "2026-04-12",
	"exam-official-receipt": "2026-04-14",
	"exam-fee": "2026-04-14",
	"exam-registered": "2026-04-15",
	"exam-sitting": "2026-04-18",
	"exam-results": "2026-04-22",
	"mtm-debriefing-paid": "2026-05-02",
	"mtm-debriefing-attended": "2026-05-02",
	"btc-paid": "2026-05-16",
};

const THROUGH_ROP_1 = {
	...THROUGH_BTC,
	"licensing-paid": "2026-05-20",
	"rop-1-ilt-1": "2026-05-26",
	"rop-1-ilt-2": "2026-05-29",
};

describe("readMyJourney", () => {
	it("shows the done groups, the current one and the two after it, and says more follow", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, {
			"career-preview-attended": "2026-03-28",
			...APPLICATION,
		});

		const journey = await readMyJourney(db, carla.userId, TODAY);

		expect(journey?.groups).toMatchObject([
			{ id: "career-preview", state: "done", doneOn: "2026-03-28" },
			{ id: "application", state: "done", doneOn: "2026-04-06" },
			{ id: "exam", state: "current" },
			{ id: "mtm-debriefing", state: "ahead" },
			{ id: "btc", state: "ahead" },
		]);
		expect(journey?.more).toBe(true);
	});

	it("counts each group's items done of those the route owes, and names no route until one is set", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, {
			"career-preview-attended": "2026-03-28",
			...APPLICATION,
			"exam-registration-form": "2026-04-10",
			"mtm-debriefing-paid": "2026-04-11",
		});

		const journey = await readMyJourney(db, carla.userId, TODAY);

		expect(
			journey?.groups.map(
				({ id, done, total }) => `${id}: ${done} of ${total}`,
			),
		).toEqual([
			"career-preview: 1 of 1",
			"application: 4 of 4",
			"exam: 1 of 12",
			"mtm-debriefing: 1 of 2",
			"btc: 0 of 1",
		]);
		expect(journey?.examRoute).toBeNull();
	});

	it("opens the current group with its items, marking the first one still to do", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, {
			"career-preview-attended": "2026-03-28",
			...APPLICATION,
			"exam-registration-form": "2026-04-10",
			"exam-atd-form": "2026-04-11",
		});

		const exam = (await readMyJourney(db, carla.userId, TODAY))?.groups[2];

		expect(exam?.state === "current" && exam.items.slice(0, 4)).toEqual([
			{
				name: "Registration form",
				kind: "tick",
				state: "done",
				doneOn: "2026-04-10",
			},
			{ name: "Valid government ID", kind: "tick", state: "current" },
			{
				name: "Authority to Deduct form",
				kind: "tick",
				state: "done",
				doneOn: "2026-04-11",
			},
			{
				name: "Photo and e-signature on Form 0930",
				kind: "tick",
				state: "open",
			},
		]);
	});

	it("leaves out what another exam route asks for", async () => {
		const paolo = await signedUp("Paolo Reyes");
		await db
			.update(recruit)
			.set({ examRoute: "ic-online" })
			.where(eq(recruit.id, paolo.recruitId));
		await ticked(paolo.recruitId, {
			"career-preview-attended": "2026-03-28",
			...APPLICATION,
			"exam-registration-form": "2026-04-10",
			"exam-valid-id": "2026-04-10",
			"exam-atd-form": "2026-04-11",
		});

		const journey = await readMyJourney(db, paolo.userId, TODAY);
		const exam = journey?.groups[2];

		expect(journey?.examRoute).toBe("IC Online Trad/Variable");
		expect(exam && `${exam.done} of ${exam.total}`).toBe("3 of 9");

		expect(
			exam?.state === "current" &&
				exam.items.map(({ name, state }) => `${name}: ${state}`),
		).toEqual([
			"Registration form: done",
			"Valid government ID: done",
			"Authority to Deduct form: done",
			"1x1 or passport photo: current",
			"Official receipt: open",
			"Exam fee: open",
			"Registered for the exam: open",
			"Exam sitting: open",
			"Results: open",
		]);
	});

	it("says no more follow once the second group ahead is the last", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, THROUGH_BTC);

		const journey = await readMyJourney(db, carla.userId, TODAY);

		expect(journey?.groups.map(({ id, state }) => `${id}: ${state}`)).toEqual([
			"career-preview: done",
			"application: done",
			"exam: done",
			"mtm-debriefing: done",
			"btc: done",
			"licensing: current",
			"rop-1: ahead",
			"coding: ahead",
		]);
		expect(journey?.more).toBe(false);
	});

	it("shows every group done once they are coded, coding on the day the agent list appointed them", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, THROUGH_ROP_1);
		await db.insert(agent).values({
			agentCode: "70123456",
			name: "SISON, CARLA",
			appointmentDate: "2026-06-03",
		});
		await db
			.update(recruit)
			.set({ agentCode: "70123456" })
			.where(eq(recruit.id, carla.recruitId));

		const journey = await readMyJourney(db, carla.userId, TODAY);

		expect(journey?.groups.every((group) => group.state === "done")).toBe(true);
		expect(journey?.groups.at(-1)).toEqual({
			id: "coding",
			name: "Coding",
			done: 2,
			total: 2,
			state: "done",
			doneOn: "2026-06-03",
		});
		expect(journey?.more).toBe(false);
	});

	it("gives a done agent code its value while date coded waits on the agent list", async () => {
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, THROUGH_ROP_1);
		await db
			.update(recruit)
			.set({ agentCode: "70123456" })
			.where(eq(recruit.id, carla.recruitId));

		const coding = (await readMyJourney(db, carla.userId, TODAY))?.groups.at(
			-1,
		);

		expect(coding?.state === "current" && coding.items).toEqual([
			{ name: "Date coded", kind: "coded-on", state: "current" },
			{
				name: "Agent code",
				kind: "agent-code",
				state: "done",
				value: "70123456",
			},
		]);
	});

	it("gives an undone item in the current group the day, time, place and link of the recruit's upcoming session", async () => {
		const carla = await signedUp("Carla Sison");
		const paolo = await signedUp("Paolo Reyes");
		await inSession(
			"session-preview",
			"career-preview-attended",
			"2026-10-01",
			"Ortigas",
			[carla.recruitId],
			{ startsAt: "14:00", meetingLink: "https://meet.example.test/cp" },
		);
		await inSession("session-exam", "exam-sitting", "2026-10-09", null, [
			carla.recruitId,
		]);

		const current = async (userId: string) =>
			(await readMyJourney(db, userId, TODAY))?.groups.find(
				(group) => group.state === "current",
			);

		expect(await current(carla.userId)).toMatchObject({
			id: "career-preview",
			items: [
				{
					name: "Career preview",
					state: "current",
					scheduled: {
						on: "2026-10-01",
						startsAt: "14:00",
						place: "Ortigas",
						meetingLink: "https://meet.example.test/cp",
					},
				},
			],
		});
		const paolos = await current(paolo.userId);
		expect(paolos?.state === "current" && paolos.items).toEqual([
			{ name: "Career preview", kind: "dated", state: "current" },
		]);
	});

	it("carries neither the recruit's name, their inviter nor a receipt, whatever else it carries", async () => {
		// one recruit on the coding pair, their code typed; one paid up to the exam's receipt
		const carla = await signedUp("Carla Sison");
		await ticked(carla.recruitId, THROUGH_ROP_1);
		await db
			.update(recruit)
			.set({ examRoute: "iiap-online-trad", agentCode: "70123456" })
			.where(eq(recruit.id, carla.recruitId));
		const paolo = await signedUp("Paolo Reyes");
		await ticked(paolo.recruitId, {
			"career-preview-attended": "2026-03-28",
			...APPLICATION,
			"exam-fee": "2026-04-14",
		});
		await db
			.update(recruitItem)
			.set({ receiptNumber: "OR-55123" })
			.where(eq(recruitItem.itemId, "exam-fee"));
		// one batch, so each could read the other's name through it
		await inSession(
			"session-exam-batch",
			"exam-sitting",
			"2026-10-02",
			"Makati",
			[carla.recruitId, paolo.recruitId],
		);

		const shape = JSON.stringify([
			await readMyJourney(db, carla.userId, TODAY),
			await readMyJourney(db, paolo.userId, TODAY),
		]);

		for (const carried of [
			"IIAP Online Traditional",
			'"value":"70123456"',
			'"name":"Exam fee","kind":"payment","state":"done"',
			'"scheduled":{"on":"2026-10-02","startsAt":null,"place":"Makati","meetingLink":null}',
		]) {
			expect(shape).toContain(carried);
		}
		for (const personal of [
			"Carla",
			"Sison",
			"Paolo",
			"Reyes",
			"example.test",
			DIVINA,
			"Divina",
			"DIVINA",
			"fb.com",
			"OR-55123",
			"session-exam-batch",
		]) {
			expect(shape).not.toContain(personal);
		}
	});

	it("names the route a done career preview came by on its closed group, and none on another", async () => {
		const carla = await signedUp("Carla Sison");
		await db.insert(recruitItem).values({
			recruitId: carla.recruitId,
			itemId: "career-preview-attended",
			doneOn: "2026-09-20",
			via: "table-top",
		});
		await ticked(carla.recruitId, APPLICATION);

		const [preview, application] =
			(await readMyJourney(db, carla.userId, TODAY))?.groups ?? [];

		expect(preview).toEqual({
			id: "career-preview",
			name: "Career preview",
			done: 1,
			total: 1,
			state: "done",
			doneOn: "2026-09-20",
			via: "table-top",
		});
		expect(application).toEqual({
			id: "application",
			name: expect.any(String),
			done: 4,
			total: 4,
			state: "done",
			doneOn: "2026-04-06",
		});
	});

	it("reads nothing for a seat's sign-in, which holds no recruit record", async () => {
		const carla = await signedUp("Carla Sison");

		expect(await readMyJourney(db, carla.userId, TODAY)).not.toBeNull();
		expect(await readMyJourney(db, "seat-divina", TODAY)).toBeNull();
	});
});
