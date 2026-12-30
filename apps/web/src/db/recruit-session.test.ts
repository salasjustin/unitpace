import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	recruit,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";

/**
 * a session the admin schedules for one dated journey item, and the recruits in its batch (ticket
 * t35). asserted against a real d1 with every migration applied, so the item named below is the
 * journey's seeded one and the cascades are the migrated ones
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

beforeEach(async () => {
	await db.batch([
		db.delete(recruitSessionMember),
		db.delete(recruitSession),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values({ agentCode: "70100002" });
	// raw, because the role a recruit signs in under is the auth leg's to type
	await d1.d1
		.prepare(
			"insert into user (id, name, email, role, status) values ('user-ella', 'Ella Villanueva', 'ella@example.test', 'recruit', 'active'), ('user-jun', 'Jun Reyes', 'jun@example.test', 'recruit', 'active')",
		)
		.run();
	await db.insert(recruit).values([
		{
			id: "recruit-ella",
			userId: "user-ella",
			invitedBy: "70100002",
			via: "link",
			signedUpOn: "2026-09-01",
		},
		{
			id: "recruit-jun",
			userId: "user-jun",
			invitedBy: "70100002",
			via: "qr",
			signedUpOn: "2026-09-02",
		},
	]);
	await db.insert(recruitSession).values({
		id: "session-exam",
		itemId: "exam-sitting",
		heldOn: "2026-10-02",
		place: "Makati",
		createdOn: "2026-09-24",
	});
});

const membersOf = (sessionId: string) =>
	db
		.select({ recruitId: recruitSessionMember.recruitId })
		.from(recruitSessionMember)
		.where(eq(recruitSessionMember.sessionId, sessionId))
		.orderBy(asc(recruitSessionMember.recruitId));

it("holds a session for an item on a day, at a place, with the recruits in its batch", async () => {
	await db.insert(recruitSessionMember).values([
		{ sessionId: "session-exam", recruitId: "recruit-ella" },
		{ sessionId: "session-exam", recruitId: "recruit-jun" },
	]);

	expect(await db.select().from(recruitSession)).toEqual([
		{
			id: "session-exam",
			itemId: "exam-sitting",
			heldOn: "2026-10-02",
			startsAt: null,
			place: "Makati",
			meetingLink: null,
			createdOn: "2026-09-24",
		},
	]);
	expect(await membersOf("session-exam")).toEqual([
		{ recruitId: "recruit-ella" },
		{ recruitId: "recruit-jun" },
	]);
});

it("holds an online career preview at its start time, with an added recruit in its batch", async () => {
	await db.insert(recruit).values({
		id: "recruit-mae",
		userId: null,
		name: "Mae Santos",
		invitedBy: "70100002",
		via: "added",
		signedUpOn: "2026-09-20",
	});
	await db.insert(recruitSession).values({
		id: "session-preview",
		itemId: "career-preview-attended",
		heldOn: "2026-10-04",
		startsAt: "14:00",
		meetingLink: "https://meet.example.test/preview",
		createdOn: "2026-09-24",
	});
	await db
		.insert(recruitSessionMember)
		.values({ sessionId: "session-preview", recruitId: "recruit-mae" });

	expect(
		await db
			.select({
				startsAt: recruitSession.startsAt,
				place: recruitSession.place,
				meetingLink: recruitSession.meetingLink,
			})
			.from(recruitSession)
			.where(eq(recruitSession.id, "session-preview")),
	).toEqual([
		{
			startsAt: "14:00",
			place: null,
			meetingLink: "https://meet.example.test/preview",
		},
	]);
	expect(await membersOf("session-preview")).toEqual([
		{ recruitId: "recruit-mae" },
	]);
});

/** the sqlite message behind a refused write; drizzle wraps it as the cause of its own */
const refusal = (write: Promise<unknown>) =>
	write.then(
		() => "written",
		(error: Error) => String(error.cause),
	);

it("refuses the same recruit twice in one session", async () => {
	const tick = () =>
		db
			.insert(recruitSessionMember)
			.values({ sessionId: "session-exam", recruitId: "recruit-ella" });
	await tick();

	expect(await refusal(tick())).toMatch(
		/UNIQUE constraint failed: recruit_session_member\.session_id, recruit_session_member\.recruit_id/,
	);
});

it("takes its members with it when the session goes", async () => {
	await db.insert(recruitSessionMember).values([
		{ sessionId: "session-exam", recruitId: "recruit-ella" },
		{ sessionId: "session-exam", recruitId: "recruit-jun" },
	]);

	await db.delete(recruitSession).where(eq(recruitSession.id, "session-exam"));

	expect(await membersOf("session-exam")).toEqual([]);
});

it("drops a recruit from the batch when the recruit goes, and keeps the session", async () => {
	await db.insert(recruitSessionMember).values([
		{ sessionId: "session-exam", recruitId: "recruit-ella" },
		{ sessionId: "session-exam", recruitId: "recruit-jun" },
	]);

	await db.delete(recruit).where(eq(recruit.id, "recruit-ella"));

	expect(await membersOf("session-exam")).toEqual([
		{ recruitId: "recruit-jun" },
	]);
	expect(await db.$count(recruitSession)).toBe(1);
});

it("holds both cascades on the batch and no delete rule on the item, as migrated", async () => {
	const rules = (table: string) =>
		d1.d1
			.prepare(
				'select "from", "table", "to", on_delete from pragma_foreign_key_list(?) order by "from"',
			)
			.bind(table)
			.all()
			.then(({ results }) => results);

	expect(await rules("recruit_session_member")).toEqual([
		{ from: "recruit_id", table: "recruit", to: "id", on_delete: "CASCADE" },
		{
			from: "session_id",
			table: "recruit_session",
			to: "id",
			on_delete: "CASCADE",
		},
	]);
	expect(await rules("recruit_session")).toEqual([
		{
			from: "item_id",
			table: "journey_item",
			to: "id",
			on_delete: "NO ACTION",
		},
	]);
});
