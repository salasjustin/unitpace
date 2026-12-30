import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, recruit, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";

/**
 * the recruit's record, apart from their identity: the name and email are the `user` row's, and
 * this table holds what the unit keeps about them beside it (ticket t25). asserted against a real
 * d1 with every migration applied, since the uniqueness, the cascade and the agent key are the
 * halves no write path can bypass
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
	await db.batch([db.delete(recruit), db.delete(user), db.delete(agent)]);
	await db.insert(agent).values({ agentCode: "70100002" });
	// raw, because the role a recruit signs in under is the auth leg's to type
	await d1.d1
		.prepare(
			"insert into user (id, name, email, role, status) values ('user-ella', 'Ella Villanueva', 'ella@example.test', 'recruit', 'active')",
		)
		.run();
});

const signUp = (
	id: string,
	fields: Partial<typeof recruit.$inferInsert> = {},
) =>
	db.insert(recruit).values({
		id,
		userId: "user-ella",
		invitedBy: "70100002",
		via: "link",
		signedUpOn: "2026-09-24",
		...fields,
	});

/** the sqlite message behind a refused write; drizzle wraps it as the cause of its own */
const refusal = (write: Promise<unknown>) =>
	write.then(
		() => "written",
		(error: Error) => String(error.cause),
	);

it("records a recruit against their sign-in, the agent who invited them and how they arrived", async () => {
	await signUp("recruit-ella", {
		facebook: "fb.com/ella.villanueva",
		via: "qr",
	});

	expect(
		await db.select().from(recruit).where(eq(recruit.id, "recruit-ella")),
	).toEqual([
		{
			id: "recruit-ella",
			userId: "user-ella",
			invitedBy: "70100002",
			via: "qr",
			facebook: "fb.com/ella.villanueva",
			signedUpOn: "2026-09-24",
			examRoute: null,
			agentCode: null,
			name: null,
		},
	]);
});

it("holds records added by name for people not on the app, any number with no sign-in", async () => {
	await signUp("recruit-jun", {
		userId: null,
		name: "Jun Reyes",
		via: "added",
	});
	await signUp("recruit-mae", {
		userId: null,
		name: "Mae Santos",
		via: "added",
	});

	expect(
		await db
			.select({ id: recruit.id, userId: recruit.userId, name: recruit.name })
			.from(recruit)
			.orderBy(recruit.id),
	).toEqual([
		{ id: "recruit-jun", userId: null, name: "Jun Reyes" },
		{ id: "recruit-mae", userId: null, name: "Mae Santos" },
	]);
});

it("refuses a second record for the same sign-in", async () => {
	await signUp("recruit-ella");

	expect(await refusal(signUp("recruit-ella-again"))).toMatch(
		/UNIQUE constraint failed: recruit\.user_id/,
	);
});

it("holds the exam route and agent code the admin names, one code to one recruit", async () => {
	await d1.d1
		.prepare(
			"insert into user (id, name, email, role, status) values ('user-jun', 'Jun Reyes', 'jun@example.test', 'recruit', 'active'), ('user-rico', 'Rico Tan', 'rico@example.test', 'recruit', 'active')",
		)
		.run();
	await signUp("recruit-ella", {
		examRoute: "ic-online",
		agentCode: "70100311",
	});

	expect(
		await refusal(
			signUp("recruit-jun", { userId: "user-jun", agentCode: "70100311" }),
		),
	).toMatch(/UNIQUE constraint failed: recruit\.agent_code/);
	// no code yet is the common case, and many recruits share it
	await signUp("recruit-jun", { userId: "user-jun" });
	await signUp("recruit-rico", { userId: "user-rico" });

	expect(
		await db
			.select({
				id: recruit.id,
				examRoute: recruit.examRoute,
				agentCode: recruit.agentCode,
			})
			.from(recruit)
			.orderBy(recruit.id),
	).toEqual([
		{ id: "recruit-ella", examRoute: "ic-online", agentCode: "70100311" },
		{ id: "recruit-jun", examRoute: null, agentCode: null },
		{ id: "recruit-rico", examRoute: null, agentCode: null },
	]);
});

it("refuses a link naming an agent code the unit does not have", async () => {
	expect(
		await refusal(signUp("recruit-ella", { invitedBy: "70199999" })),
	).toMatch(/FOREIGN KEY constraint failed/);
	expect(await db.select().from(recruit)).toEqual([]);
});

it("goes with the sign-in it belongs to", async () => {
	await signUp("recruit-ella");

	await db.delete(user).where(eq(user.id, "user-ella"));

	expect(await db.select().from(recruit)).toEqual([]);
});

it("holds the cascade on the sign-in and no delete rule on the agent, as migrated", async () => {
	const { results } = await d1.d1
		.prepare(
			'select "from", "table", "to", on_delete from pragma_foreign_key_list(\'recruit\') order by "from"',
		)
		.all();

	expect(results).toEqual([
		{
			from: "invited_by",
			table: "agent",
			to: "agent_code",
			on_delete: "NO ACTION",
		},
		{ from: "user_id", table: "user", to: "id", on_delete: "CASCADE" },
	]);
});
