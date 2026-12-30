import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthEnv } from "@/auth/env";
import type { EmailMessage } from "@/auth/mailer";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	journeyItemRoute,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	markSessionAttendance,
	readRecruitSessions,
	writeCancel,
	writeEdit,
	writeSchedule,
} from "./recruit-session.server";
import {
	cancelRecruitSessionAndEmail,
	editRecruitSessionAndEmail,
	scheduleRecruitSessionAndEmail,
} from "./session-email.server";

/** one d1 for the file, with the board's 25 seeded journey items; recruits and sessions wiped between tests */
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
const ELLA = "recruit-ella";
const JUN = "recruit-jun";
const ROSA = "recruit-rosa";
const MARA = "recruit-mara";

let outbox: EmailMessage[];

beforeEach(async () => {
	outbox = [];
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
	await signedUp(ELLA, "Ella Villanueva", true);
	// jun has never signed in, so his address is unproven
	await signedUp(JUN, "Jun Reyes", false);
});

/** a record an agent added by name, for someone not on the app */
async function added(id: string, name: string) {
	await db.insert(recruit).values({
		id,
		name,
		invitedBy: DIVINA,
		via: "added",
		signedUpOn: "2026-09-01",
	});
}

async function signedUp(id: string, name: string, verified: boolean) {
	await db.insert(user).values({
		id: `user-${id}`,
		name,
		email: `${id}@example.test`,
		emailVerified: verified,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id,
		userId: `user-${id}`,
		invitedBy: DIVINA,
		via: "link",
		signedUpOn: "2026-09-01",
	});
}

const schedule = (fields: Partial<Parameters<typeof writeSchedule>[1]> = {}) =>
	writeSchedule(
		db,
		{
			actor: "admin",
			itemId: "exam-sitting",
			heldOn: "2026-10-02",
			startsAt: null,
			place: null,
			meetingLink: null,
			recruitIds: [ELLA],
			...fields,
		},
		TODAY,
	);

describe("writeSchedule", () => {
	it("schedules a dated item's sitting ahead of today, at a time, place and link, with its batch", async () => {
		const result = await writeSchedule(
			db,
			{
				actor: "admin",
				itemId: "exam-sitting",
				heldOn: "2026-10-02",
				startsAt: "14:00",
				place: "Makati",
				meetingLink: "https://meet.example.test/abc",
				recruitIds: [JUN, ELLA],
			},
			TODAY,
		);

		expect(result).toMatchObject({ ok: true, sessionId: expect.any(String) });
		const { upcoming } = await readRecruitSessions(db, TODAY);
		expect(upcoming).toEqual([
			{
				id: result.ok && result.sessionId,
				item: { id: "exam-sitting", name: "Exam sitting" },
				heldOn: "2026-10-02",
				startsAt: "14:00",
				place: "Makati",
				meetingLink: "https://meet.example.test/abc",
				members: [
					{ recruitId: ELLA, name: "Ella Villanueva", attended: false },
					{ recruitId: JUN, name: "Jun Reyes", attended: false },
				],
			},
		]);
	});

	it("refuses an item that is not dated, and one no item holds, scheduling nothing", async () => {
		expect(await schedule({ itemId: "exam-fee" })).toEqual({
			ok: false,
			reason: "not_dated",
		});
		expect(await schedule({ itemId: "application-tin" })).toEqual({
			ok: false,
			reason: "not_dated",
		});
		expect(await schedule({ itemId: "no-such-item" })).toEqual({
			ok: false,
			reason: "unknown_item",
		});
		expect(await readRecruitSessions(db, TODAY)).toMatchObject({
			upcoming: [],
		});
	});

	it("refuses a career preview with no start time, which every other item may leave out", async () => {
		expect(
			await schedule({ itemId: "career-preview-attended", startsAt: null }),
		).toEqual({ ok: false, reason: "starts_at_required" });
		expect(await schedule({ startsAt: null })).toMatchObject({ ok: true });
		expect(
			await schedule({
				itemId: "career-preview-attended",
				startsAt: "09:30",
				place: "Makati office",
			}),
		).toMatchObject({ ok: true });
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map(
				(session) => session.item.id,
			),
		).toEqual(["exam-sitting", "career-preview-attended"]);
	});

	it("refuses a career preview with neither a place nor a link, which every other item may leave out", async () => {
		const preview = {
			itemId: "career-preview-attended",
			startsAt: "09:30",
		};

		expect(
			await schedule({ ...preview, place: null, meetingLink: null }),
		).toEqual({ ok: false, reason: "place_or_link_required" });
		expect(
			await schedule({
				...preview,
				place: null,
				meetingLink: "https://meet.example.test/abc",
			}),
		).toMatchObject({ ok: true });
		expect(await schedule({ place: null, meetingLink: null })).toMatchObject({
			ok: true,
		});
	});

	it("refuses a recruit no record holds, naming the id, and schedules nobody", async () => {
		expect(await schedule({ recruitIds: [ELLA, "recruit-gone"] })).toEqual({
			ok: false,
			reason: "unknown_recruit",
			recruitIds: ["recruit-gone"],
		});
		expect(await readRecruitSessions(db, TODAY)).toMatchObject({
			upcoming: [],
		});
	});

	it("refuses a recruit already holding an upcoming session for the item, naming them and it", async () => {
		const first = await schedule({ heldOn: "2026-10-02" });

		const second = await schedule({
			heldOn: "2026-10-09",
			recruitIds: [JUN, ELLA],
		});

		expect(second).toEqual({
			ok: false,
			reason: "already_scheduled",
			held: [
				{
					recruitId: ELLA,
					name: "Ella Villanueva",
					sessionId: first.ok && first.sessionId,
					heldOn: "2026-10-02",
				},
			],
		});
		const { upcoming } = await readRecruitSessions(db, TODAY);
		expect(upcoming.map((session) => session.heldOn)).toEqual(["2026-10-02"]);
	});

	it("refuses a recruit who has already done the item, naming them, and schedules nobody", async () => {
		await db
			.insert(recruitItem)
			.values({ recruitId: JUN, itemId: "exam-sitting", doneOn: "2026-09-10" });

		expect(await schedule({ recruitIds: [ELLA, JUN] })).toEqual({
			ok: false,
			reason: "already_done",
			done: [{ recruitId: JUN, name: "Jun Reyes" }],
		});
		expect(await readRecruitSessions(db, TODAY)).toMatchObject({
			upcoming: [],
		});
	});

	it("lands one session for a double-pressed schedule, refusing the second press", async () => {
		const presses = await Promise.all([schedule(), schedule()]);

		expect(
			presses.map((press) => press.ok).sort((a, b) => Number(a) - Number(b)),
		).toEqual([false, true]);
		const { upcoming } = await readRecruitSessions(db, TODAY);
		expect(upcoming).toHaveLength(1);
	});

	it("schedules a recruit whose session for the item is past, or whose upcoming one is another item's", async () => {
		await schedule({ heldOn: "2026-09-20" });
		await schedule({ itemId: "rop-1-ilt-1", heldOn: "2026-10-02" });

		expect(await schedule({ heldOn: "2026-10-09" })).toMatchObject({
			ok: true,
		});
	});

	it("moves a recruit out of their other upcoming session for the item when told to", async () => {
		const first = await schedule({ recruitIds: [ELLA, JUN] });

		const second = await schedule({
			heldOn: "2026-10-09",
			recruitIds: [ELLA],
			move: true,
		});

		expect(second).toMatchObject({ ok: true });
		const { upcoming } = await readRecruitSessions(db, TODAY);
		expect(
			upcoming.map(({ id, members }) => ({
				id,
				members: members.map((member) => member.recruitId),
			})),
		).toEqual([
			{ id: first.ok && first.sessionId, members: [JUN] },
			{ id: second.ok && second.sessionId, members: [ELLA] },
		]);
	});

	it("records a past session again with a recruit added as a new session holding both", async () => {
		const first = await scheduled({ heldOn: "2026-09-24", recruitIds: [ELLA] });

		const again = await schedule({
			heldOn: "2026-09-24",
			recruitIds: [ELLA, JUN],
		});

		expect(again).toMatchObject({ ok: true });
		expect(again.ok && again.sessionId).not.toBe(first);
		const { past } = await readRecruitSessions(db, TODAY);
		// two recorded on one day keep no order between them
		expect(
			past
				.map((one) => one.members.map((member) => member.recruitId))
				.sort((a, b) => a.length - b.length),
		).toEqual([[ELLA], [ELLA, JUN]]);
	});

	it("moves every recruit into a slot twin to one already holding some of them", async () => {
		await scheduled({ recruitIds: [ELLA] });

		const moved = await schedule({ recruitIds: [ELLA, JUN], move: true });

		expect(moved).toMatchObject({ ok: true, joined: [ELLA, JUN] });
		expect((await upcomingNow()).map((one) => one.members)).toEqual([
			[],
			[ELLA, JUN],
		]);
	});

	it("refuses an agent, even one past the screen's guard", async () => {
		expect(await schedule({ actor: "agent" })).toEqual({
			ok: false,
			reason: "agent_seat",
		});
		expect(await readRecruitSessions(db, TODAY)).toMatchObject({
			upcoming: [],
		});
	});
});

/** a session scheduled for the edits, cancels and marks below to act on */
async function scheduled(fields: Parameters<typeof schedule>[0] = {}) {
	const result = await schedule(fields);
	if (!result.ok) throw new Error(`not scheduled: ${result.reason}`);
	return result.sessionId;
}

const edit = (
	sessionId: string,
	fields: Omit<Parameters<typeof writeEdit>[1], "sessionId" | "actor"> & {
		actor?: "admin" | "um" | "agent";
	} = {},
) => writeEdit(db, { actor: "admin", sessionId, ...fields }, TODAY);

const upcomingNow = async () =>
	(await readRecruitSessions(db, TODAY)).upcoming.map(
		({ id, heldOn, place, members }) => ({
			id,
			heldOn,
			place,
			members: members.map((member) => member.recruitId),
		}),
	);

describe("writeEdit", () => {
	it("moves an upcoming session's day, clears its place and replaces its batch", async () => {
		const id = await scheduled({ place: "Makati", recruitIds: [ELLA] });

		expect(
			await edit(id, { heldOn: "2026-10-16", place: null, recruitIds: [JUN] }),
		).toMatchObject({ ok: true });

		expect(await upcomingNow()).toEqual([
			{ id, heldOn: "2026-10-16", place: null, members: [JUN] },
		]);
	});

	it("sets and clears a session's start time and link", async () => {
		const id = await scheduled({ startsAt: "09:00" });

		expect(
			await edit(id, {
				startsAt: "14:30",
				meetingLink: "https://meet.example.test/abc",
			}),
		).toMatchObject({ ok: true });
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map(
				({ startsAt, meetingLink }) => ({ startsAt, meetingLink }),
			),
		).toEqual([
			{ startsAt: "14:30", meetingLink: "https://meet.example.test/abc" },
		]);

		await edit(id, { startsAt: null, meetingLink: null });
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map(
				({ startsAt, meetingLink }) => ({ startsAt, meetingLink }),
			),
		).toEqual([{ startsAt: null, meetingLink: null }]);
	});

	it("refuses clearing a career preview's start time", async () => {
		const id = await scheduled({
			itemId: "career-preview-attended",
			startsAt: "09:00",
			place: "Makati office",
		});

		expect(await edit(id, { startsAt: null })).toEqual({
			ok: false,
			reason: "starts_at_required",
		});
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map(
				(session) => session.startsAt,
			),
		).toEqual(["09:00"]);
	});

	it("refuses an edit leaving a career preview with neither a place nor a link, but lets one of the two go", async () => {
		const id = await scheduled({
			itemId: "career-preview-attended",
			startsAt: "09:00",
			place: "Makati office",
			meetingLink: "https://meet.example.test/abc",
		});

		expect(await edit(id, { place: null })).toMatchObject({ ok: true });
		expect(await edit(id, { meetingLink: null })).toEqual({
			ok: false,
			reason: "place_or_link_required",
		});
		expect(
			await edit(id, { place: "Ortigas office", meetingLink: null }),
		).toMatchObject({ ok: true });
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map(
				({ place, meetingLink }) => ({ place, meetingLink }),
			),
		).toEqual([{ place: "Ortigas office", meetingLink: null }]);
	});

	it("leaves what it is not sent as it was", async () => {
		const id = await scheduled({ place: "Makati", recruitIds: [ELLA, JUN] });

		await edit(id, { place: "Ortigas" });

		expect(await upcomingNow()).toEqual([
			{ id, heldOn: "2026-10-02", place: "Ortigas", members: [ELLA, JUN] },
		]);
	});

	it("changes the batch alone", async () => {
		const id = await scheduled({ recruitIds: [ELLA] });

		expect(await edit(id, { recruitIds: [ELLA, JUN] })).toMatchObject({
			ok: true,
		});

		expect(await upcomingNow()).toEqual([
			{ id, heldOn: "2026-10-02", place: null, members: [ELLA, JUN] },
		]);
	});

	it("edits a session held today, and refuses one held before it", async () => {
		const today = await scheduled({ heldOn: TODAY });
		const yesterday = await scheduled({
			heldOn: "2026-09-24",
			recruitIds: [JUN],
		});

		expect(await edit(today, { place: "Makati" })).toMatchObject({ ok: true });
		expect(await edit(yesterday, { heldOn: "2026-10-02" })).toEqual({
			ok: false,
			reason: "session_past",
		});
		const { past } = await readRecruitSessions(db, TODAY);
		expect(past.map((session) => session.heldOn)).toEqual(["2026-09-24"]);
	});

	it("refuses a session no id holds, and a recruit no record holds", async () => {
		const id = await scheduled();

		expect(await edit("session-gone", { place: "Makati" })).toEqual({
			ok: false,
			reason: "unknown_session",
		});
		expect(await edit(id, { recruitIds: ["recruit-gone"] })).toEqual({
			ok: false,
			reason: "unknown_recruit",
			recruitIds: ["recruit-gone"],
		});
	});

	it("refuses a recruit added who holds another upcoming session for the item, or moves them when told to", async () => {
		const ellas = await scheduled({ recruitIds: [ELLA] });
		const juns = await scheduled({ heldOn: "2026-10-09", recruitIds: [JUN] });

		expect(await edit(juns, { recruitIds: [JUN, ELLA] })).toEqual({
			ok: false,
			reason: "already_scheduled",
			held: [
				{
					recruitId: ELLA,
					name: "Ella Villanueva",
					sessionId: ellas,
					heldOn: "2026-10-02",
				},
			],
		});
		expect(
			await edit(juns, { recruitIds: [JUN, ELLA], move: true }),
		).toMatchObject({
			ok: true,
		});

		expect(await upcomingNow()).toMatchObject([
			{ id: ellas, members: [] },
			{ id: juns, members: [ELLA, JUN] },
		]);
	});

	it("books a recruit into one of two sessions two edits race to add them to, refusing the other whole", async () => {
		await signedUp(MARA, "Mara Cruz", true);
		const juns = await scheduled({ recruitIds: [JUN] });
		const maras = await scheduled({ heldOn: "2026-10-09", recruitIds: [MARA] });

		const edits = await Promise.all([
			edit(juns, { recruitIds: [JUN, ELLA], place: "Makati" }),
			edit(maras, { recruitIds: [MARA, ELLA], place: "Makati" }),
		]);

		expect(
			edits.map((one) => one.ok).sort((a, b) => Number(a) - Number(b)),
		).toEqual([false, true]);
		expect(edits.find((one) => !one.ok)).toMatchObject({
			reason: "already_scheduled",
			held: [{ recruitId: ELLA }],
		});
		const now = await upcomingNow();
		expect(now.filter((one) => one.members.includes(ELLA))).toHaveLength(1);
		expect(now.filter((one) => one.place === "Makati")).toHaveLength(1);
	});

	it("moves nobody when the session is cancelled between the edit's read and its write", async () => {
		const ellas = await scheduled({ recruitIds: [ELLA] });
		const juns = await scheduled({ heldOn: "2026-10-09", recruitIds: [JUN] });
		const cancelledFirst = new Proxy(db, {
			get(target, key, receiver) {
				if (key !== "batch") return Reflect.get(target, key, receiver);
				return async (statements: Parameters<Db["batch"]>[0]) => {
					await db.delete(recruitSession).where(eq(recruitSession.id, juns));
					return target.batch(statements);
				};
			},
		});

		expect(
			await writeEdit(
				cancelledFirst,
				{
					actor: "admin",
					sessionId: juns,
					recruitIds: [JUN, ELLA],
					move: true,
				},
				TODAY,
			),
		).toEqual({ ok: false, reason: "unknown_session" });
		expect(await upcomingNow()).toMatchObject([{ id: ellas, members: [ELLA] }]);
	});

	it("refuses a recruit added who has done the item, but keeps a member ticked since", async () => {
		const id = await scheduled({ recruitIds: [ELLA] });
		await db.insert(recruitItem).values([
			{ recruitId: ELLA, itemId: "exam-sitting", doneOn: "2026-09-24" },
			{ recruitId: JUN, itemId: "exam-sitting", doneOn: "2026-09-10" },
		]);

		expect(await edit(id, { recruitIds: [ELLA, JUN] })).toEqual({
			ok: false,
			reason: "already_done",
			done: [{ recruitId: JUN, name: "Jun Reyes" }],
		});
		expect(
			await edit(id, { recruitIds: [ELLA], place: "Makati" }),
		).toMatchObject({
			ok: true,
		});
		expect(await upcomingNow()).toMatchObject([{ members: [ELLA] }]);
	});

	it("refuses an agent", async () => {
		const id = await scheduled({ place: "Makati" });

		expect(await edit(id, { place: "Ortigas", actor: "agent" })).toEqual({
			ok: false,
			reason: "agent_seat",
		});
		expect(await upcomingNow()).toMatchObject([{ place: "Makati" }]);
	});
});

describe("writeCancel", () => {
	const cancel = (
		sessionId: string,
		actor: "admin" | "um" | "agent" = "admin",
	) => writeCancel(db, { actor, sessionId }, TODAY);

	it("cancels a session held today or later, its batch with it", async () => {
		const today = await scheduled({ heldOn: TODAY });
		const ahead = await scheduled({ itemId: "rop-1-ilt-1" });

		expect(await cancel(today)).toMatchObject({ ok: true });
		expect(await cancel(ahead, "um")).toMatchObject({ ok: true });

		expect(await upcomingNow()).toEqual([]);
		expect(await db.select().from(recruitSessionMember)).toEqual([]);
	});

	it("refuses a session held before today, one no id holds, and an agent", async () => {
		const yesterday = await scheduled({ heldOn: "2026-09-24" });
		const ahead = await scheduled({ itemId: "rop-1-ilt-1" });

		expect(await cancel(yesterday)).toEqual({
			ok: false,
			reason: "session_past",
		});
		expect(await cancel("session-gone")).toEqual({
			ok: false,
			reason: "unknown_session",
		});
		expect(await cancel(ahead, "agent")).toEqual({
			ok: false,
			reason: "agent_seat",
		});

		const { upcoming, past } = await readRecruitSessions(db, TODAY);
		expect([...upcoming, ...past].map((session) => session.id)).toEqual([
			ahead,
			yesterday,
		]);
	});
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

const mark = (
	sessionId: string,
	attended: string[],
	actor: "admin" | "um" | "agent" = "admin",
) => markSessionAttendance(deps(), { actor, sessionId, attended }, TODAY);

describe("markSessionAttendance", () => {
	it("ticks each attendee's item done on the session's day, and leaves an absentee open in the batch", async () => {
		const id = await scheduled({
			heldOn: "2026-09-20",
			recruitIds: [ELLA, JUN],
		});

		expect(await mark(id, [ELLA])).toMatchObject({ ok: true });

		const [session] = (await readRecruitSessions(db, TODAY)).past;
		expect(session?.members).toEqual([
			{ recruitId: ELLA, name: "Ella Villanueva", attended: true },
			{ recruitId: JUN, name: "Jun Reyes", attended: false },
		]);
		expect(
			await db
				.select({
					recruitId: recruitItem.recruitId,
					doneOn: recruitItem.doneOn,
				})
				.from(recruitItem)
				.where(eq(recruitItem.itemId, "exam-sitting")),
		).toEqual([{ recruitId: ELLA, doneOn: "2026-09-20" }]);
	});

	it("records a career preview's attendance as by session, and another item's with no route", async () => {
		const preview = await scheduled({
			itemId: "career-preview-attended",
			heldOn: "2026-09-20",
			startsAt: "14:00",
			place: "Makati office",
		});
		const exam = await scheduled({ heldOn: "2026-09-21" });

		await mark(preview, [ELLA]);
		await mark(exam, [ELLA]);

		expect(
			await db
				.select({ itemId: recruitItem.itemId, via: recruitItem.via })
				.from(recruitItem)
				.orderBy(recruitItem.itemId),
		).toEqual([
			{ itemId: "career-preview-attended", via: "session" },
			{ itemId: "exam-sitting", via: null },
		]);
	});

	it("records an attendee previewed at a table top already as by session, on the session's day", async () => {
		const id = await scheduled({
			itemId: "career-preview-attended",
			heldOn: "2026-09-20",
			startsAt: "14:00",
			place: "Makati office",
		});
		await db.insert(recruitItem).values({
			recruitId: ELLA,
			itemId: "career-preview-attended",
			doneOn: "2026-09-18",
			via: "table-top",
		});

		expect(await mark(id, [ELLA])).toMatchObject({ ok: true });

		expect(
			await db
				.select({ doneOn: recruitItem.doneOn, via: recruitItem.via })
				.from(recruitItem),
		).toEqual([{ doneOn: "2026-09-20", via: "session" }]);
	});

	it("marks a session held today, and refuses one not yet held", async () => {
		const today = await scheduled({ heldOn: TODAY });
		const ahead = await scheduled({
			itemId: "rop-1-ilt-1",
			heldOn: "2026-09-26",
		});

		expect(await mark(today, [ELLA])).toMatchObject({ ok: true });
		expect(await mark(ahead, [ELLA])).toEqual({
			ok: false,
			reason: "session_not_held",
		});
		expect(
			(await db.select().from(recruitItem)).map((row) => row.itemId),
		).toEqual(["exam-sitting"]);
	});

	it("emails a signed-in attendee whose tick completes a group, once, and not one never signed in", async () => {
		const id = await scheduled({
			itemId: "career-preview-attended",
			heldOn: "2026-09-20",
			startsAt: "14:00",
			place: "Makati office",
			recruitIds: [ELLA, JUN],
		});

		await mark(id, [ELLA, JUN]);

		expect(outbox.map((sent) => [sent.to, sent.subject])).toEqual([
			["recruit-ella@example.test", "Your Career preview step is done"],
		]);
		const [session] = (await readRecruitSessions(db, TODAY)).past;
		expect(session?.members.map((member) => member.attended)).toEqual([
			true,
			true,
		]);
	});

	it("refuses an attendee outside the batch, a session no id holds, and an agent, ticking nothing", async () => {
		const id = await scheduled({ heldOn: "2026-09-20", recruitIds: [ELLA] });

		expect(await mark(id, [ELLA, JUN])).toEqual({
			ok: false,
			reason: "not_a_member",
			recruitIds: [JUN],
		});
		expect(await mark("session-gone", [ELLA])).toEqual({
			ok: false,
			reason: "unknown_session",
		});
		expect(await mark(id, [ELLA], "agent")).toEqual({
			ok: false,
			reason: "agent_seat",
		});
		expect(await db.select().from(recruitItem)).toEqual([]);
	});
});

describe("readRecruitSessions", () => {
	it("lists upcoming sessions soonest first, today's among them", async () => {
		await schedule({ heldOn: "2026-10-09", recruitIds: [ELLA] });
		await schedule({ itemId: "rop-1-ilt-1", heldOn: TODAY, place: "Ortigas" });
		await schedule({ heldOn: "2026-10-02", recruitIds: [JUN] });

		const { upcoming } = await readRecruitSessions(db, TODAY);

		expect(
			upcoming.map((session) => `${session.heldOn} ${session.item.name}`),
		).toEqual([
			"2026-09-25 ILT 1",
			"2026-10-02 Exam sitting",
			"2026-10-09 Exam sitting",
		]);
	});

	it("lists past sessions latest first, a member attended by a tick on the session's day", async () => {
		await schedule({ heldOn: "2026-09-20", recruitIds: [ELLA, JUN] });
		await schedule({ itemId: "rop-1-ilt-1", heldOn: "2026-09-24" });
		await db.insert(recruitItem).values([
			{ recruitId: ELLA, itemId: "exam-sitting", doneOn: "2026-09-20" },
			// ticked on another day: a sitting elsewhere, not this one
			{ recruitId: JUN, itemId: "exam-sitting", doneOn: "2026-09-22" },
		]);

		const { past } = await readRecruitSessions(db, TODAY);

		expect(
			past.map(({ heldOn, item, members }) => ({
				heldOn,
				item: item.name,
				members,
			})),
		).toEqual([
			{
				heldOn: "2026-09-24",
				item: "ILT 1",
				members: [
					{ recruitId: ELLA, name: "Ella Villanueva", attended: false },
				],
			},
			{
				heldOn: "2026-09-20",
				item: "Exam sitting",
				members: [
					{ recruitId: ELLA, name: "Ella Villanueva", attended: true },
					{ recruitId: JUN, name: "Jun Reyes", attended: false },
				],
			},
		]);
	});

	it("offers every dated item in journey order, with the recruits who still owe it and any session they are down for", async () => {
		await db.insert(recruitItem).values({
			recruitId: ELLA,
			itemId: "career-preview-attended",
			doneOn: "2026-09-02",
		});
		const exam = await scheduled({ recruitIds: [ELLA] });
		await scheduled({ itemId: "rop-1-ilt-1", heldOn: "2026-09-20" });

		const { choices } = await readRecruitSessions(db, TODAY);

		const ella = {
			recruitId: ELLA,
			name: "Ella Villanueva",
			onApp: true,
			signedIn: true,
		};
		const jun = {
			recruitId: JUN,
			name: "Jun Reyes",
			onApp: true,
			signedIn: false,
		};
		expect(choices).toEqual([
			{
				item: {
					id: "career-preview-attended",
					name: "Career preview",
				},
				owing: [{ ...jun, upcoming: null }],
			},
			{
				item: { id: "exam-sitting", name: "Exam sitting" },
				owing: [
					{ ...ella, upcoming: { sessionId: exam, heldOn: "2026-10-02" } },
					{ ...jun, upcoming: null },
				],
			},
			{
				item: { id: "mtm-debriefing-attended", name: "Debriefing" },
				owing: [
					{ ...ella, upcoming: null },
					{ ...jun, upcoming: null },
				],
			},
			{
				item: { id: "rop-1-ilt-1", name: "ILT 1" },
				// her ilt 1 sitting is past, and she was not ticked on it
				owing: [
					{ ...ella, upcoming: null },
					{ ...jun, upcoming: null },
				],
			},
			{
				item: { id: "rop-1-ilt-2", name: "ILT 2" },
				owing: [
					{ ...ella, upcoming: null },
					{ ...jun, upcoming: null },
				],
			},
		]);
	});

	it("offers a recruit not on the app by the name they were added under, and seats them in a batch", async () => {
		await added(ROSA, "Rosa Dizon");

		const { choices } = await readRecruitSessions(db, TODAY);
		expect(choices[0]?.owing).toContainEqual({
			recruitId: ROSA,
			name: "Rosa Dizon",
			onApp: false,
			signedIn: false,
			upcoming: null,
		});

		await scheduled({
			itemId: "career-preview-attended",
			startsAt: "14:00",
			place: "Makati office",
			recruitIds: [ROSA, ELLA],
		});
		expect((await readRecruitSessions(db, TODAY)).upcoming[0]?.members).toEqual(
			[
				{ recruitId: ELLA, name: "Ella Villanueva", attended: false },
				{ recruitId: ROSA, name: "Rosa Dizon", attended: false },
			],
		);
		expect(
			await schedule({
				itemId: "career-preview-attended",
				startsAt: "09:00",
				place: "Makati office",
				heldOn: "2026-10-09",
				recruitIds: [ROSA],
			}),
		).toMatchObject({
			reason: "already_scheduled",
			held: [{ recruitId: ROSA, name: "Rosa Dizon" }],
		});
	});

	it("names a recruit not on the app who has done the item", async () => {
		await added(ROSA, "Rosa Dizon");
		await db.insert(recruitItem).values({
			recruitId: ROSA,
			itemId: "exam-sitting",
			doneOn: "2026-09-10",
		});

		expect(await schedule({ recruitIds: [ROSA] })).toEqual({
			ok: false,
			reason: "already_done",
			done: [{ recruitId: ROSA, name: "Rosa Dizon" }],
		});
	});

	it("offers an item held to one exam route only to the recruits on it or on none yet", async () => {
		await db
			.update(recruit)
			.set({ examRoute: "ic-online" })
			.where(eq(recruit.id, ELLA));
		await db
			.insert(journeyItemRoute)
			.values({ itemId: "rop-1-ilt-2", route: "iiap-online-trad" });
		try {
			const { choices } = await readRecruitSessions(db, TODAY);

			expect(
				choices
					.find((choice) => choice.item.id === "rop-1-ilt-2")
					?.owing.map((owing) => owing.recruitId),
			).toEqual([JUN]);
		} finally {
			await db
				.delete(journeyItemRoute)
				.where(eq(journeyItemRoute.itemId, "rop-1-ilt-2"));
		}
	});

	it("keeps the last five past sessions", async () => {
		for (const day of ["10", "11", "12", "13", "14", "15"]) {
			await schedule({ heldOn: `2026-09-${day}` });
		}

		const { past } = await readRecruitSessions(db, TODAY);

		expect(past.map((session) => session.heldOn)).toEqual([
			"2026-09-15",
			"2026-09-14",
			"2026-09-13",
			"2026-09-12",
			"2026-09-11",
		]);
	});
});

describe("session emails", () => {
	const ROSA_ADDED = async () => added(ROSA, "Rosa Dizon");
	const PREVIEW = {
		actor: "admin",
		itemId: "career-preview-attended",
		heldOn: "2026-10-02",
		startsAt: "14:00",
		place: "Makati office",
		meetingLink: null,
		recruitIds: [ELLA, JUN, ROSA],
	} as const;
	const sent = () =>
		outbox
			.map((message) => [message.to, message.subject] as const)
			.sort(([aTo, aSub], [bTo, bSub]) =>
				aTo < bTo ? -1 : aTo > bTo ? 1 : aSub < bSub ? -1 : aSub > bSub ? 1 : 0,
			);

	it("invites each member signed in to a scheduled career preview, and nobody unproven or added by name", async () => {
		await ROSA_ADDED();

		const result = await scheduleRecruitSessionAndEmail(
			deps(),
			{ ...PREVIEW, recruitIds: [...PREVIEW.recruitIds] },
			TODAY,
		);

		expect(result).toMatchObject({ ok: true });
		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview: Friday 2 October, 2:00 PM",
			],
		]);
		expect(outbox[0]?.text).toContain("At Makati office.");
		expect(outbox[0]?.text).toContain("https://pru.example.com/recruit");
	});

	it("sends nothing for another item's session, nor for a refused schedule", async () => {
		await scheduleRecruitSessionAndEmail(
			deps(),
			{ ...PREVIEW, itemId: "exam-sitting", recruitIds: [ELLA] },
			TODAY,
		);
		await scheduleRecruitSessionAndEmail(
			deps(),
			{ ...PREVIEW, startsAt: null, recruitIds: [ELLA] },
			TODAY,
		);

		expect(outbox).toEqual([]);
		expect(
			(await readRecruitSessions(db, TODAY)).upcoming.map((one) => one.item.id),
		).toEqual(["exam-sitting"]);
	});

	it("invites nobody to a career preview scheduled on a day already past, and keeps it for attendance", async () => {
		const result = await scheduleRecruitSessionAndEmail(
			deps(),
			{ ...PREVIEW, heldOn: "2026-09-24", recruitIds: [ELLA] },
			TODAY,
		);

		expect(result).toMatchObject({ ok: true });
		expect(outbox).toEqual([]);
		expect((await readRecruitSessions(db, TODAY)).past).toHaveLength(1);
	});

	it("lands one session and one invite each for a double-pressed schedule that moves its batch", async () => {
		await scheduledPreview([ELLA]);
		outbox = [];

		const presses = await Promise.all(
			[1, 2].map(() =>
				scheduleRecruitSessionAndEmail(
					deps(),
					{ ...PREVIEW, heldOn: "2026-10-09", recruitIds: [ELLA], move: true },
					TODAY,
				),
			),
		);

		expect(presses.map((press) => press.ok)).toEqual([true, true]);
		const { upcoming } = await readRecruitSessions(db, TODAY);
		expect(
			upcoming.map(({ heldOn, members }) => ({
				heldOn,
				members: members.map((member) => member.recruitId),
			})),
		).toEqual([
			{ heldOn: "2026-10-02", members: [] },
			{ heldOn: "2026-10-09", members: [ELLA] },
		]);
		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
			[
				"recruit-ella@example.test",
				"Career preview: Friday 9 October, 2:00 PM",
			],
		]);
	});

	it("tells a member a schedule or edit moves that they are out of their other upcoming career preview", async () => {
		await signedUp(MARA, "Mara Cruz", true);
		const first = await scheduledPreview([ELLA, MARA]);
		const second = await scheduledPreview([JUN]);
		await db
			.update(recruitSession)
			.set({ heldOn: "2026-10-09" })
			.where(eq(recruitSession.id, second));

		await scheduleRecruitSessionAndEmail(
			deps(),
			{ ...PREVIEW, heldOn: "2026-10-16", recruitIds: [ELLA], move: true },
			TODAY,
		);
		await editAndEmail(second, { recruitIds: [JUN, MARA], move: true });

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
			[
				"recruit-ella@example.test",
				"Career preview: Friday 16 October, 2:00 PM",
			],
			[
				"recruit-mara@example.test",
				"Career preview cancelled: Friday 2 October",
			],
			[
				"recruit-mara@example.test",
				"Career preview: Friday 9 October, 2:00 PM",
			],
		]);
		expect(await readRecruitSessions(db, TODAY)).toMatchObject({
			upcoming: [{ id: first, members: [] }, { id: second }, {}],
		});
	});

	it("lands one session and one invite each for a schedule sent twice under one session id", async () => {
		const sessionId = crypto.randomUUID();

		const presses = await Promise.all(
			[1, 2].map(() =>
				scheduleRecruitSessionAndEmail(
					deps(),
					{ ...PREVIEW, recruitIds: [ELLA], sessionId },
					TODAY,
				),
			),
		);

		expect(presses).toEqual([
			{ ok: true, sessionId },
			{ ok: true, sessionId },
		]);
		expect((await readRecruitSessions(db, TODAY)).upcoming).toHaveLength(1);
		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview: Friday 2 October, 2:00 PM",
			],
		]);
	});

	it("keeps the schedule when the send fails", async () => {
		const failing = {
			...deps(),
			mailer: async () => {
				throw new Error("smtp down");
			},
		};

		expect(
			await scheduleRecruitSessionAndEmail(
				failing,
				{ ...PREVIEW, recruitIds: [ELLA] },
				TODAY,
			),
		).toMatchObject({ ok: true });
		expect((await readRecruitSessions(db, TODAY)).upcoming).toHaveLength(1);
	});

	const scheduledPreview = async (recruitIds: string[]) => {
		const result = await writeSchedule(db, { ...PREVIEW, recruitIds }, TODAY);
		if (!result.ok) throw new Error(`not scheduled: ${result.reason}`);
		return result.sessionId;
	};
	const editAndEmail = (
		sessionId: string,
		fields: Omit<Parameters<typeof writeEdit>[1], "sessionId" | "actor">,
	) =>
		editRecruitSessionAndEmail(
			deps(),
			{ actor: "admin", sessionId, ...fields },
			TODAY,
		);

	it("on an edit, invites a member added, tells one removed it is cancelled, and a member staying nothing when nothing that matters moved", async () => {
		await ROSA_ADDED();
		await signedUp(MARA, "Mara Cruz", true);
		const id = await scheduledPreview([ELLA, ROSA]);

		expect(await editAndEmail(id, { recruitIds: [MARA, JUN, ROSA] })).toEqual({
			ok: true,
		});

		// jun is added too, but his address is unproven
		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
			[
				"recruit-mara@example.test",
				"Career preview: Friday 2 October, 2:00 PM",
			],
		]);
	});

	it("tells a member staying that the session moved when its day, time, place or link changed", async () => {
		const id = await scheduledPreview([ELLA, JUN]);

		for (const change of [
			{ heldOn: "2026-10-03" },
			{ startsAt: "15:00" },
			{ place: "Ortigas office" },
			{ meetingLink: "https://meet.example.test/abc" },
		]) {
			outbox = [];
			await editAndEmail(id, change);
			expect(sent(), JSON.stringify(change)).toHaveLength(1);
		}
		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview changed: Saturday 3 October, 3:00 PM",
			],
		]);
		expect(outbox[0]?.text).toContain(
			"At Ortigas office, or online: https://meet.example.test/abc",
		);
	});

	it("tells nobody staying or added that a session moved to a day already past, which is on record now", async () => {
		await signedUp(MARA, "Mara Cruz", true);
		const id = await scheduledPreview([ELLA]);

		expect(
			await editAndEmail(id, {
				heldOn: "2026-09-24",
				recruitIds: [ELLA, MARA],
			}),
		).toMatchObject({ ok: true });

		expect(outbox).toEqual([]);
	});

	it("tells each member once of a double-pressed edit", async () => {
		await signedUp(MARA, "Mara Cruz", true);
		const id = await scheduledPreview([ELLA]);

		await Promise.all(
			[1, 2].map(() =>
				editAndEmail(id, { heldOn: "2026-10-03", recruitIds: [MARA] }),
			),
		);

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
			[
				"recruit-mara@example.test",
				"Career preview: Saturday 3 October, 2:00 PM",
			],
		]);
	});

	it("tells nobody when an edit changes nothing that matters, or is refused", async () => {
		const id = await scheduledPreview([ELLA, JUN]);

		await editAndEmail(id, { place: "Makati office", recruitIds: [JUN, ELLA] });
		await editAndEmail(id, { startsAt: null, place: "Ortigas office" });

		expect(outbox).toEqual([]);
	});

	/** a career preview scheduled before sessions took a time */
	const untimedPreview = async (recruitIds: string[]) => {
		await db.insert(recruitSession).values({
			id: "session-untimed",
			itemId: "career-preview-attended",
			heldOn: "2026-10-02",
			place: "Makati office",
			createdOn: "2026-09-01",
		});
		await db.insert(recruitSessionMember).values(
			recruitIds.map((recruitId) => ({
				sessionId: "session-untimed",
				recruitId,
			})),
		);
		return "session-untimed";
	};

	it("gives a session with no time one on an edit, telling a member staying it moved and one added they are in", async () => {
		await signedUp(MARA, "Mara Cruz", true);
		const id = await untimedPreview([ELLA]);

		await editAndEmail(id, { startsAt: "15:00", recruitIds: [ELLA, MARA] });

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview changed: Friday 2 October, 3:00 PM",
			],
			[
				"recruit-mara@example.test",
				"Career preview: Friday 2 October, 3:00 PM",
			],
		]);
	});

	it("tells each member once that a double-pressed cancel is off", async () => {
		const id = await scheduledPreview([ELLA]);

		await Promise.all(
			[1, 2].map(() =>
				cancelRecruitSessionAndEmail(
					deps(),
					{ actor: "admin", sessionId: id },
					TODAY,
				),
			),
		);

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
		]);
	});

	it("tells a member a session with no time is cancelled, naming its day alone", async () => {
		const id = await untimedPreview([ELLA]);

		await cancelRecruitSessionAndEmail(
			deps(),
			{ actor: "admin", sessionId: id },
			TODAY,
		);

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
		]);
		expect(outbox[0]?.text).toContain(
			"Your Career preview on Friday 2 October is cancelled.",
		);
	});

	it("sends nothing on an edit to another item's session", async () => {
		const id = await scheduled({ recruitIds: [ELLA] });

		await editAndEmail(id, { heldOn: "2026-10-09", recruitIds: [JUN] });

		expect(outbox).toEqual([]);
	});

	it("tells every member signed in that a cancelled career preview is off, and nobody for another item", async () => {
		await ROSA_ADDED();
		const id = await scheduledPreview([ELLA, JUN, ROSA]);
		const exam = await scheduled({ recruitIds: [ELLA] });

		for (const sessionId of [id, exam]) {
			expect(
				await cancelRecruitSessionAndEmail(
					deps(),
					{ actor: "admin", sessionId },
					TODAY,
				),
			).toMatchObject({ ok: true });
		}

		expect(sent()).toEqual([
			[
				"recruit-ella@example.test",
				"Career preview cancelled: Friday 2 October",
			],
		]);
		expect(outbox[0]?.text).toContain(
			"Your Career preview on Friday 2 October, 2:00 PM is cancelled.",
		);
	});
});
