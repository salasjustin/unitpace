import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	activityWriteFor,
	recordActivity,
	writeActivities,
} from "@/activity/activity.server";
import { readComposerCatalogue } from "@/activity/compose-catalogue.server";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	challenge,
	challengeGroup,
	challengeMember,
	challengeRow,
	recruit,
	recruitItem,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	addChallengeMember,
	addChallengeRow,
	addOnTheSpotRow,
	createChallenge,
	createChallengeGroup,
	deleteChallenge,
	deleteChallengeGroup,
	deleteChallengeRow,
	editChallengeRow,
	readChallenge,
	readChallenges,
	renameChallenge,
	renameChallengeGroup,
	reorderChallengeGroups,
	reorderChallengeRows,
	rescheduleChallenge,
	setChallengeFirstDays,
	setChallengeGoal,
	setChallengeMembers,
	setChallengePrize,
	setChallengeRowGroup,
} from "./compose-challenge.server";

/**
 * one d1 for the file and nothing wiped between tests, so each composes a challenge of its own and
 * reads back only that one
 */
let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

const ALEX = "70180023";
const MIA = "70106992";

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
	await db.insert(agent).values([
		{ agentCode: ALEX, name: "Alex Reyes" },
		{ agentCode: MIA, name: null },
	]);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const asUm = { actor: "um" } as const;
const APRIL = { startDate: "2026-04-01", endDate: "2026-04-30" };
/** a day before april, so a reschedule meets no started challenge's rule */
const BEFORE_APRIL = "2026-03-01";

/** a fresh challenge over april, its id handed back */
async function aChallenge(title: string) {
	const made = await createChallenge(db, { ...asUm, ...APRIL, title });
	if (!made.ok) throw new Error(made.reason);
	return made.id;
}

describe("a new challenge", () => {
	it("reads back with its window, no rows, no members and no standings", async () => {
		const id = await aChallenge("April Running Man");

		await expect(readChallenge(db, id)).resolves.toEqual({
			id,
			title: "April Running Man",
			...APRIL,
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
			groups: [],
			rows: [],
			members: [],
			score: { challengeId: id, members: [] },
		});
	});

	it("reads as null under an id no challenge holds", async () => {
		await expect(readChallenge(db, "no-such-challenge")).resolves.toBeNull();
	});
});

/** a row's rule as it reads when nothing narrows it */
const NO_CONDITIONS = { countDays: false, minApi: null };

/** an edit's variants and rule when the test is not about them */
const UNNARROWED = { variantIds: [], rule: NO_CONDITIONS };

/** the dials a row carries when a test is not about them */
const PLAIN = {
	pointsEach: 5,
	forEveryN: null,
	dailyCap: null,
	totalCap: null,
} as const;

describe("adding a row", () => {
	it("appends rows in the order added, each read under its base's names", async () => {
		const challengeId = await aChallenge("Rows in order");

		const approach = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "approached" },
			...PLAIN,
			pointsEach: 10,
			forEveryN: 25,
			dailyCap: 10,
		});
		const booth = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { activityTypeId: "booth", variantIds: ["booth-table-top"] },
			...PLAIN,
			pointsEach: 20,
		});
		if (!approach.ok || !booth.ok) throw new Error("expected two rows");

		const read = await readChallenge(db, challengeId);
		expect(read?.rows).toEqual([
			{
				id: approach.id,
				funnelStep: "approached",
				activityTypeId: null,
				activityName: null,
				variants: [],
				rule: NO_CONDITIONS,
				client: null,
				pointsEach: 10,
				forEveryN: 25,
				dailyCap: 10,
				totalCap: null,
				groupId: null,
			},
			{
				id: booth.id,
				funnelStep: null,
				activityTypeId: "booth",
				activityName: "Booth",
				variants: [{ id: "booth-table-top", name: "table top" }],
				rule: NO_CONDITIONS,
				client: null,
				...PLAIN,
				pointsEach: 20,
				groupId: null,
			},
		]);
	});

	it("reads back every variant a row narrows to, across two axes, and its rule", async () => {
		const challengeId = await aChallenge("FB branding on Mondays");

		const post = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: {
				activityTypeId: "post",
				variantIds: ["post-for-branding", "post-where-fb-wall"],
			},
			rule: { countDays: true, minApi: null },
			...PLAIN,
		});
		if (!post.ok) throw new Error(post.reason);

		expect(await rowsOf(challengeId)).toMatchObject([
			{
				id: post.id,
				variants: [
					{ id: "post-where-fb-wall", name: "FB wall" },
					{ id: "post-for-branding", name: "branding" },
				],
				rule: { countDays: true, minApi: null },
			},
		]);
		expect(await retiredVariantOf(post.id)).toBeNull();
	});

	it("refuses a variant of another activity, which would match nothing and pay nothing", async () => {
		const challengeId = await aChallenge("Mismatched variant");

		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId,
				base: {
					activityTypeId: "booth",
					variantIds: ["booth-table-top", "post-where-fb-wall"],
				},
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "variant_not_on_activity" });
		expect((await readChallenge(db, challengeId))?.rows).toEqual([]);
	});

	it("refuses an api floor on any base but issued, and takes it on issued", async () => {
		const challengeId = await aChallenge("Big cases");
		const floor = { countDays: false, minApi: 3_600_000 };

		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId,
				base: { funnelStep: "closed" },
				rule: floor,
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "min_api_not_on_issued" });
		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId,
				base: { activityTypeId: "post", variantIds: [] },
				rule: floor,
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "min_api_not_on_issued" });
		const issued = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "issued" },
			rule: floor,
			...PLAIN,
		});

		expect(issued.ok).toBe(true);
		expect(await rowsOf(challengeId)).toMatchObject([
			{ funnelStep: "issued", rule: floor },
		]);
	});

	it("refuses an activity no row holds, a funnel step's id among them", async () => {
		const challengeId = await aChallenge("Unknown activity");

		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId,
				base: { activityTypeId: "submitted", variantIds: [] },
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_activity" });
	});

	it("refuses a row on a challenge no row holds", async () => {
		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId: "no-such-challenge",
				base: { funnelStep: "issued" },
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});
});

/** a challenge holding one funnel-step row per step given, their ids in that order */
async function withRows(
	title: string,
	steps: readonly ("approached" | "presented" | "closed")[],
) {
	const challengeId = await aChallenge(title);
	const rowIds: string[] = [];
	for (const funnelStep of steps) {
		const row = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep },
			...PLAIN,
		});
		if (!row.ok) throw new Error(row.reason);
		rowIds.push(row.id);
	}
	return { challengeId, rowIds };
}

const rowsOf = async (challengeId: string) =>
	(await readChallenge(db, challengeId))?.rows ?? [];

/** the retired single-variant column, which no write may set again */
const retiredVariantOf = (rowId: string) =>
	d1.d1
		.prepare("select variant_id from challenge_row where id = ?1")
		.bind(rowId)
		.first("variant_id");

describe("a row's dials", () => {
	it("replaces every dial, a cleared one back to null", async () => {
		const { challengeId, rowIds } = await withRows("Dials", ["approached"]);
		const [rowId = ""] = rowIds;
		await editChallengeRow(db, {
			...asUm,
			rowId,
			pointsEach: 10,
			forEveryN: 25,
			dailyCap: 10,
			totalCap: 100,
			...UNNARROWED,
		});

		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId,
				...PLAIN,
				pointsEach: 3,
				...UNNARROWED,
			}),
		).resolves.toEqual({ ok: true });
		expect(await rowsOf(challengeId)).toMatchObject([
			{ id: rowId, ...PLAIN, pointsEach: 3 },
		]);
	});

	it("refuses a row no challenge holds", async () => {
		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId: "no-such-row",
				...PLAIN,
				...UNNARROWED,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_row" });
	});

	it("replaces the row's variants and rule with the ones sent", async () => {
		const challengeId = await aChallenge("Narrowed on edit");
		const post = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { activityTypeId: "post", variantIds: ["post-for-gratitude"] },
			rule: { countDays: false, minApi: null },
			...PLAIN,
		});
		if (!post.ok) throw new Error(post.reason);

		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId: post.id,
				...PLAIN,
				variantIds: ["post-where-fb-wall", "post-for-branding"],
				rule: { countDays: true, minApi: null },
			}),
		).resolves.toEqual({ ok: true });
		expect(await rowsOf(challengeId)).toMatchObject([
			{
				variants: [
					{ id: "post-where-fb-wall", name: "FB wall" },
					{ id: "post-for-branding", name: "branding" },
				],
				rule: { countDays: true, minApi: null },
			},
		]);
		expect(await retiredVariantOf(post.id)).toBeNull();

		await editChallengeRow(db, {
			...asUm,
			rowId: post.id,
			...PLAIN,
			...UNNARROWED,
		});
		expect(await rowsOf(challengeId)).toMatchObject([
			{ variants: [], rule: NO_CONDITIONS },
		]);
	});

	it("refuses a variant the row's activity does not hold, and any on a funnel step", async () => {
		const { challengeId, rowIds } = await withRows("Edit refusals", [
			"approached",
		]);
		const [stepRowId = ""] = rowIds;
		const booth = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { activityTypeId: "booth", variantIds: ["booth-table-top"] },
			...PLAIN,
		});
		if (!booth.ok) throw new Error(booth.reason);

		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId: booth.id,
				...PLAIN,
				...UNNARROWED,
				variantIds: ["post-where-fb-wall"],
			}),
		).resolves.toEqual({ ok: false, reason: "variant_not_on_activity" });
		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId: stepRowId,
				...PLAIN,
				...UNNARROWED,
				variantIds: ["booth-table-top"],
			}),
		).resolves.toEqual({ ok: false, reason: "variant_not_on_activity" });
		expect((await rowsOf(challengeId))[1]).toMatchObject({
			variants: [{ id: "booth-table-top" }],
		});
	});

	it("refuses an api floor on a row that is not issued", async () => {
		const { rowIds } = await withRows("Edit floor", ["closed"]);
		const [rowId = ""] = rowIds;

		await expect(
			editChallengeRow(db, {
				...asUm,
				rowId,
				...PLAIN,
				variantIds: [],
				rule: { countDays: false, minApi: 3_600_000 },
			}),
		).resolves.toEqual({ ok: false, reason: "min_api_not_on_issued" });
	});
});

describe("deleting a row", () => {
	it("takes the one row off and leaves its siblings", async () => {
		const { challengeId, rowIds } = await withRows("Delete a row", [
			"approached",
			"presented",
		]);

		await expect(
			deleteChallengeRow(db, { ...asUm, rowId: rowIds[0] ?? "" }),
		).resolves.toEqual({ ok: true });
		expect((await rowsOf(challengeId)).map((row) => row.id)).toEqual([
			rowIds[1],
		]);
	});

	it("refuses a row no challenge holds", async () => {
		await expect(
			deleteChallengeRow(db, { ...asUm, rowId: "no-such-row" }),
		).resolves.toEqual({ ok: false, reason: "unknown_row" });
	});
});

describe("reordering rows", () => {
	it("puts the rows in the order sent", async () => {
		const { challengeId, rowIds } = await withRows("Reorder", [
			"approached",
			"presented",
			"closed",
		]);
		const [a = "", b = "", c = ""] = rowIds;

		await expect(
			reorderChallengeRows(db, { ...asUm, challengeId, rowIds: [c, a, b] }),
		).resolves.toEqual({ ok: true });
		expect((await rowsOf(challengeId)).map((row) => row.id)).toEqual([c, a, b]);
	});

	it("refuses an order that is not the challenge's own rows, from a screen read before a change", async () => {
		const { challengeId, rowIds } = await withRows("Stale order", [
			"approached",
			"presented",
		]);
		const [a = "", b = ""] = rowIds;

		for (const stale of [[a], [a, b, "gone"], [b, b]]) {
			await expect(
				reorderChallengeRows(db, { ...asUm, challengeId, rowIds: stale }),
			).resolves.toEqual({ ok: false, reason: "rows_changed" });
		}
		expect((await rowsOf(challengeId)).map((row) => row.id)).toEqual([a, b]);
	});
});

describe("a challenge's members", () => {
	it("replaces the set, named where the export names them, and scores each on the read", async () => {
		const { challengeId, rowIds } = await withRows("Members", ["approached"]);
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [MIA] });
		await writeActivities(db, [
			activityWriteFor({
				agentCode: ALEX,
				date: "2026-04-02",
				recordedBy: "agent",
				what: { funnelStep: "approached" },
			}),
		]);

		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId,
				agentCodes: [ALEX, MIA],
			}),
		).resolves.toEqual({ ok: true });

		const read = await readChallenge(db, challengeId);
		expect(read?.members).toEqual([
			{ agentCode: MIA, name: null },
			{ agentCode: ALEX, name: "Alex Reyes" },
		]);
		expect(read?.score.members).toEqual([
			{
				agentCode: MIA,
				rows: [{ rowId: rowIds[0], count: 0, points: 0 }],
				total: 0,
			},
			{
				agentCode: ALEX,
				rows: [{ rowId: rowIds[0], count: 1, points: 5 }],
				total: 5,
			},
		]);
	});

	it("names a seated member by the seat, else the export's spelling, else null", async () => {
		const SEATED = "70199901";
		const RENAMED = "70199902";
		await db.insert(agent).values([
			{ agentCode: SEATED, name: null },
			{ agentCode: RENAMED, name: "DELA CRUZ, JOSE" },
		]);
		await db.insert(user).values([
			{
				id: "seat-joy",
				name: "Joy Santos",
				email: "joy@example.test",
				role: "agent",
				status: "active",
				agentCode: SEATED,
			},
			{
				id: "seat-jose",
				name: "Jose dela Cruz",
				email: "jose@example.test",
				role: "agent",
				status: "active",
				agentCode: RENAMED,
			},
		]);
		const challengeId = await aChallenge("Seat names");
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [ALEX, MIA, SEATED, RENAMED],
		});

		expect((await readChallenge(db, challengeId))?.members).toEqual([
			{ agentCode: MIA, name: null },
			{ agentCode: ALEX, name: "Alex Reyes" },
			{ agentCode: SEATED, name: "Joy Santos" },
			{ agentCode: RENAMED, name: "Jose dela Cruz" },
		]);
	});

	it("refuses a code the unit holds no agent under, naming it, and keeps the set it had", async () => {
		const challengeId = await aChallenge("Unknown member");
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });

		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId,
				agentCodes: [MIA, "99999999"],
			}),
		).resolves.toEqual({
			ok: false,
			reason: "unknown_agents",
			agentCodes: ["99999999"],
		});
		expect((await readChallenge(db, challengeId))?.members).toEqual([
			{ agentCode: ALEX, name: "Alex Reyes" },
		]);
	});

	it("refuses a set bringing in an agent tagged inactive, and keeps the set it had", async () => {
		const challengeId = await aChallenge("Inactive joiner");
		const quiet = "70199995";
		await db
			.insert(agent)
			.values({ agentCode: quiet, inactiveSince: "2026-04-10" });
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });

		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId,
				agentCodes: [ALEX, quiet],
			}),
		).resolves.toEqual({ ok: false, reason: "inactive_agent" });
		expect((await readChallenge(db, challengeId))?.members).toEqual([
			{ agentCode: ALEX, name: "Alex Reyes" },
		]);
	});

	it("keeps a member tagged inactive after joining when the set is saved again", async () => {
		const challengeId = await aChallenge("Inactive member");
		const quiet = "70199994";
		await db.insert(agent).values({ agentCode: quiet });
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [quiet],
		});
		await db
			.update(agent)
			.set({ inactiveSince: "2026-04-10" })
			.where(eq(agent.agentCode, quiet));

		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId,
				agentCodes: [quiet, MIA],
			}),
		).resolves.toEqual({ ok: true });
		expect(
			(await readChallenge(db, challengeId))?.members
				.map((m) => m.agentCode)
				.sort(),
		).toEqual([MIA, quiet]);
	});

	it("drops a member tagged inactive after joining when the set is saved without them", async () => {
		const challengeId = await aChallenge("Inactive dropped");
		const quiet = "70199993";
		await db.insert(agent).values({ agentCode: quiet });
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [quiet, MIA],
		});
		await db
			.update(agent)
			.set({ inactiveSince: "2026-04-10" })
			.where(eq(agent.agentCode, quiet));

		await expect(
			setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [MIA] }),
		).resolves.toEqual({ ok: true });
		expect(
			(await readChallenge(db, challengeId))?.members.map((m) => m.agentCode),
		).toEqual([MIA]);
	});

	it("names the unknown code, not the inactive one, when a set holds both", async () => {
		const challengeId = await aChallenge("Both refusals");
		const quiet = "70199992";
		await db
			.insert(agent)
			.values({ agentCode: quiet, inactiveSince: "2026-04-10" });
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });

		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId,
				agentCodes: [quiet, "99999999"],
			}),
		).resolves.toEqual({
			ok: false,
			reason: "unknown_agents",
			agentCodes: ["99999999"],
		});
		expect((await readChallenge(db, challengeId))?.members).toEqual([
			{ agentCode: ALEX, name: "Alex Reyes" },
		]);
	});

	it("saves a set past d1's 100 bound parameters a statement", async () => {
		const many = Array.from({ length: 150 }, (_, at) => String(70300000 + at));
		for (const half of [many.slice(0, 75), many.slice(75)]) {
			await db.insert(agent).values(half.map((agentCode) => ({ agentCode })));
		}
		const challengeId = await aChallenge("Whole unit");

		await expect(
			setChallengeMembers(db, { ...asUm, challengeId, agentCodes: many }),
		).resolves.toEqual({ ok: true });
		expect((await readChallenge(db, challengeId))?.members).toHaveLength(150);
	});

	it("refuses members for a challenge no row holds", async () => {
		await expect(
			setChallengeMembers(db, {
				...asUm,
				challengeId: "no-such-challenge",
				agentCodes: [ALEX],
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});
});

describe("adding one member", () => {
	const MID_APRIL = "2026-04-15";
	const membersOf = async (challengeId: string) =>
		(await readChallenge(db, challengeId))?.members.map((m) => m.agentCode);

	it("adds the agent beside the members already there", async () => {
		const challengeId = await aChallenge("Add one");
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [MIA] });

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: ALEX,
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: true });

		expect(await membersOf(challengeId)).toEqual(
			expect.arrayContaining([MIA, ALEX]),
		);
		expect(await membersOf(challengeId)).toHaveLength(2);
	});

	it("answers ok for an agent already in, and leaves one membership", async () => {
		const challengeId = await aChallenge("Add twice");
		const add = { ...asUm, challengeId, agentCode: ALEX, today: MID_APRIL };
		await addChallengeMember(db, add);

		await expect(addChallengeMember(db, add)).resolves.toEqual({ ok: true });

		expect(await membersOf(challengeId)).toEqual([ALEX]);
	});

	it("refuses a challenge nobody holds", async () => {
		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId: crypto.randomUUID(),
				agentCode: ALEX,
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});

	it("refuses a challenge that ended before today, adding no one", async () => {
		const challengeId = await aChallenge("Ended");

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: ALEX,
				today: "2026-05-01",
			}),
		).resolves.toEqual({ ok: false, reason: "ended" });
		expect(await membersOf(challengeId)).toEqual([]);
	});

	it("takes a challenge on its last day", async () => {
		const challengeId = await aChallenge("Last day");

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: ALEX,
				today: APRIL.endDate,
			}),
		).resolves.toEqual({ ok: true });
	});

	it("refuses an agent delisted before today, adding no one", async () => {
		const challengeId = await aChallenge("Delisted");
		const delisted = "70199998";
		// the termination date is the last day in force, so the day after it is off the unit
		await db
			.insert(agent)
			.values({ agentCode: delisted, terminationDate: "2026-04-14" });

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: delisted,
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: false, reason: "delisted_agent" });
		expect(await membersOf(challengeId)).toEqual([]);
	});

	it("refuses an agent tagged inactive, and takes them again once the tag is off", async () => {
		const challengeId = await aChallenge("Inactive");
		const quiet = "70199997";
		await db
			.insert(agent)
			.values({ agentCode: quiet, inactiveSince: "2026-04-10" });

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: quiet,
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: false, reason: "inactive_agent" });
		expect(await membersOf(challengeId)).toEqual([]);

		await db
			.update(agent)
			.set({ inactiveSince: null })
			.where(eq(agent.agentCode, quiet));
		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: quiet,
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: true });
	});

	it("refuses a code no agent carries", async () => {
		const challengeId = await aChallenge("Nobody");

		await expect(
			addChallengeMember(db, {
				...asUm,
				challengeId,
				agentCode: "70199999",
				today: MID_APRIL,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_agent" });
	});
});

describe("the challenge itself", () => {
	it("renames it and moves its window", async () => {
		const id = await aChallenge("Draft title");

		await expect(
			renameChallenge(db, { ...asUm, challengeId: id, title: "May sprint" }),
		).resolves.toEqual({ ok: true });
		await expect(
			rescheduleChallenge(db, {
				...asUm,
				challengeId: id,
				today: BEFORE_APRIL,
				startDate: "2026-05-01",
				endDate: "2026-05-15",
			}),
		).resolves.toEqual({ ok: true });

		await expect(readChallenge(db, id)).resolves.toMatchObject({
			title: "May sprint",
			startDate: "2026-05-01",
			endDate: "2026-05-15",
		});
	});

	it("deletes it with its rows, groups and members", async () => {
		const { challengeId } = await withRows("Delete me", ["approached"]);
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });
		await withGroups(challengeId, ["Habits"]);
		const held = async () => [
			(
				await db
					.select()
					.from(challengeRow)
					.where(eq(challengeRow.challengeId, challengeId))
			).length,
			(
				await db
					.select()
					.from(challengeGroup)
					.where(eq(challengeGroup.challengeId, challengeId))
			).length,
			(
				await db
					.select()
					.from(challengeMember)
					.where(eq(challengeMember.challengeId, challengeId))
			).length,
		];
		expect(await held()).toEqual([1, 1, 1]);

		await expect(
			deleteChallenge(db, { ...asUm, challengeId }),
		).resolves.toEqual({ ok: true });
		await expect(readChallenge(db, challengeId)).resolves.toBeNull();
		expect(await held()).toEqual([0, 0, 0]);
	});

	it("refuses each change to a challenge no row holds", async () => {
		const challengeId = "no-such-challenge";
		const unknown = { ok: false, reason: "unknown_challenge" };

		await expect(
			renameChallenge(db, { ...asUm, challengeId, title: "x" }),
		).resolves.toEqual(unknown);
		await expect(
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: BEFORE_APRIL,
				...APRIL,
			}),
		).resolves.toEqual(unknown);
		await expect(
			deleteChallenge(db, { ...asUm, challengeId }),
		).resolves.toEqual(unknown);
	});
});

describe("a started challenge's window", () => {
	const MID_APRIL = "2026-04-10";

	it("refuses a new start once the challenge is running, and keeps the stored one", async () => {
		const challengeId = await aChallenge("Running");

		await expect(
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: MID_APRIL,
				startDate: "2026-04-12",
				endDate: "2026-04-30",
			}),
		).resolves.toEqual({ ok: false, reason: "start_locked" });
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject(APRIL);
	});

	it("locks the start from its own first day, and on an ended challenge", async () => {
		const challengeId = await aChallenge("Locked");
		const earlier = { startDate: "2026-03-25", endDate: "2026-06-30" };

		for (const today of ["2026-04-01", "2026-05-10"]) {
			await expect(
				rescheduleChallenge(db, { ...asUm, challengeId, today, ...earlier }),
			).resolves.toEqual({ ok: false, reason: "start_locked" });
		}
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject(APRIL);
	});

	it("moves a running challenge's end as far back as today and no further", async () => {
		const challengeId = await aChallenge("Running end");
		const endingOn = (endDate: string) =>
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: MID_APRIL,
				startDate: APRIL.startDate,
				endDate,
			});

		await expect(endingOn("2026-05-15")).resolves.toEqual({ ok: true });
		await expect(endingOn(MID_APRIL)).resolves.toEqual({ ok: true });
		await expect(endingOn("2026-04-09")).resolves.toEqual({
			ok: false,
			reason: "end_in_past",
		});
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject({
			startDate: APRIL.startDate,
			endDate: MID_APRIL,
		});
	});

	it("saves an ended challenge's window as it stands and reopens it past today, never to another past day", async () => {
		const challengeId = await aChallenge("Ended");
		const endingOn = (endDate: string) =>
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: "2026-05-10",
				startDate: APRIL.startDate,
				endDate,
			});

		await expect(endingOn(APRIL.endDate)).resolves.toEqual({ ok: true });
		await expect(endingOn("2026-04-20")).resolves.toEqual({
			ok: false,
			reason: "end_in_past",
		});
		await expect(endingOn("2026-05-20")).resolves.toEqual({ ok: true });
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject({
			endDate: "2026-05-20",
		});
	});

	it("moves both dates of a challenge that has not begun, the day before it would", async () => {
		const challengeId = await aChallenge("Upcoming");
		const may = { startDate: "2026-05-01", endDate: "2026-05-15" };

		await expect(
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: "2026-03-31",
				...may,
			}),
		).resolves.toEqual({ ok: true });
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject(may);
	});

	it("moves a challenge that has not begun to a window already past", async () => {
		const challengeId = await aChallenge("Backdated");
		const march = { startDate: "2026-03-01", endDate: "2026-03-15" };

		await expect(
			rescheduleChallenge(db, {
				...asUm,
				challengeId,
				today: "2026-03-20",
				...march,
			}),
		).resolves.toEqual({ ok: true });
		await expect(readChallenge(db, challengeId)).resolves.toMatchObject(march);
	});
});

describe("a challenge's goal and prize", () => {
	it("reads a goal as its points alone, and the prize as the um wrote it", async () => {
		const withGoal = await aChallenge("With goal");
		const without = await aChallenge("Without goal");
		await db
			.update(challenge)
			.set({ goalPoints: 300, prize: "Dinner for the top three" })
			.where(eq(challenge.id, withGoal));

		expect((await readChallenge(db, withGoal))?.goal).toEqual({ points: 300 });
		await expect(readChallenge(db, withGoal)).resolves.toMatchObject({
			prize: "Dinner for the top three",
		});
		await expect(readChallenge(db, without)).resolves.toMatchObject({
			goal: null,
			prize: null,
		});
		const list = await readChallenges(db);
		expect(list.find((summary) => summary.id === withGoal)?.goal).toEqual({
			points: 300,
		});
	});
});

describe("setting a goal", () => {
	it("sets the points, and clears them", async () => {
		const challengeId = await aChallenge("Goal set");

		await expect(
			setChallengeGoal(db, { ...asUm, challengeId, goal: { points: 300 } }),
		).resolves.toEqual({ ok: true });
		expect((await readChallenge(db, challengeId))?.goal).toEqual({
			points: 300,
		});

		await expect(
			setChallengeGoal(db, { ...asUm, challengeId, goal: null }),
		).resolves.toEqual({ ok: true });
		expect((await readChallenge(db, challengeId))?.goal).toBeNull();
	});

	it("refuses a challenge no one holds", async () => {
		await expect(
			setChallengeGoal(db, {
				...asUm,
				challengeId: "no-such-challenge",
				goal: { points: 300 },
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});
});

describe("setting a prize", () => {
	it("stores the um's words, and clears them", async () => {
		const challengeId = await aChallenge("Prize set");

		await expect(
			setChallengePrize(db, {
				...asUm,
				challengeId,
				prize: "Dinner for the top three",
			}),
		).resolves.toEqual({ ok: true });
		expect((await readChallenge(db, challengeId))?.prize).toBe(
			"Dinner for the top three",
		);

		await setChallengePrize(db, { ...asUm, challengeId, prize: null });
		expect((await readChallenge(db, challengeId))?.prize).toBeNull();
	});

	it("refuses a challenge no one holds", async () => {
		await expect(
			setChallengePrize(db, {
				...asUm,
				challengeId: "no-such-challenge",
				prize: "Dinner",
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});
});

/** headings for a challenge, inserted in reverse so their order has to come from sort order */
async function withGroups(challengeId: string, names: readonly string[]) {
	const groups = names.map((name, sortOrder) => ({
		id: `${challengeId}-${name}`,
		challengeId,
		name,
		sortOrder,
	}));
	await db.insert(challengeGroup).values([...groups].reverse());
	return groups.map((group) => group.id);
}

/** puts a row under a group; the ids come off destructured lists, so either may be missing */
async function group(rowId: string | undefined, groupId: string | undefined) {
	if (rowId === undefined || groupId === undefined)
		throw new Error("expected a row and a group");
	await db
		.update(challengeRow)
		.set({ groupId })
		.where(eq(challengeRow.id, rowId));
}

describe("a challenge's groups", () => {
	it("reads its groups in the um's order, each row under its own and an ungrouped row under none", async () => {
		const { challengeId, rowIds } = await withRows("KASH Passport", [
			"approached",
			"presented",
		]);
		const [knowledge, attitude] = await withGroups(challengeId, [
			"Knowledge",
			"Attitude",
		]);
		await group(rowIds[0], attitude);

		const read = await readChallenge(db, challengeId);

		expect(read?.groups).toEqual([
			{ id: knowledge, name: "Knowledge" },
			{ id: attitude, name: "Attitude" },
		]);
		expect(read?.rows.map((row) => row.groupId)).toEqual([attitude, null]);
	});

	it("keeps a row whose group is deleted, ungrouped", async () => {
		const { challengeId, rowIds } = await withRows("Group removed", [
			"approached",
		]);
		const [habits] = await withGroups(challengeId, ["Habits"]);
		await group(rowIds[0], habits);

		await db
			.delete(challengeGroup)
			.where(eq(challengeGroup.challengeId, challengeId));

		const read = await readChallenge(db, challengeId);
		expect(read?.groups).toEqual([]);
		expect(read?.rows.map((row) => [row.id, row.groupId])).toEqual([
			[rowIds[0], null],
		]);
	});

	it("goes with its challenge", async () => {
		const { challengeId, rowIds } = await withRows("Grouped then deleted", [
			"approached",
		]);
		const [skills] = await withGroups(challengeId, ["Skills"]);
		await group(rowIds[0], skills);

		await expect(
			deleteChallenge(db, { ...asUm, challengeId }),
		).resolves.toEqual({ ok: true });
		await expect(
			db
				.select()
				.from(challengeGroup)
				.where(eq(challengeGroup.challengeId, challengeId)),
		).resolves.toEqual([]);
	});
});

/** a group made through the write, its id handed back */
async function aGroup(challengeId: string, name: string) {
	const made = await createChallengeGroup(db, { ...asUm, challengeId, name });
	if (!made.ok) throw new Error(made.reason);
	return made.id;
}

describe("composing groups", () => {
	it("adds each group last in the challenge's order", async () => {
		const challengeId = await aChallenge("Groups added");

		const knowledge = await aGroup(challengeId, "Knowledge");
		const attitude = await aGroup(challengeId, "Attitude");

		expect((await readChallenge(db, challengeId))?.groups).toEqual([
			{ id: knowledge, name: "Knowledge" },
			{ id: attitude, name: "Attitude" },
		]);
	});

	it("refuses a challenge no one holds", async () => {
		await expect(
			createChallengeGroup(db, {
				...asUm,
				challengeId: "no-such-challenge",
				name: "Knowledge",
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});

	it("refuses a name the challenge already groups under, whatever its capitals, naming the holder", async () => {
		const challengeId = await aChallenge("Group twice");
		const skills = await aGroup(challengeId, "Skills");

		await expect(
			createChallengeGroup(db, { ...asUm, challengeId, name: "skills" }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: skills, name: "Skills" },
		});
		const other = await aChallenge("Another with Skills");
		await expect(
			createChallengeGroup(db, { ...asUm, challengeId: other, name: "Skills" }),
		).resolves.toMatchObject({ ok: true });
	});

	it("renames a group, to its own name recapitalised too, and refuses a sibling's", async () => {
		const challengeId = await aChallenge("Group renamed");
		const habits = await aGroup(challengeId, "habits");
		const skills = await aGroup(challengeId, "Skills");

		await expect(
			renameChallengeGroup(db, { ...asUm, groupId: habits, name: "Habits" }),
		).resolves.toEqual({ ok: true });
		await expect(
			renameChallengeGroup(db, { ...asUm, groupId: habits, name: "SKILLS" }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: skills, name: "Skills" },
		});
		expect((await readChallenge(db, challengeId))?.groups).toEqual([
			{ id: habits, name: "Habits" },
			{ id: skills, name: "Skills" },
		]);
	});

	it("puts the groups in the order sent", async () => {
		const challengeId = await aChallenge("Groups reordered");
		const k = await aGroup(challengeId, "Knowledge");
		const a = await aGroup(challengeId, "Attitude");
		const h = await aGroup(challengeId, "Habits");

		await expect(
			reorderChallengeGroups(db, { ...asUm, challengeId, groupIds: [h, k, a] }),
		).resolves.toEqual({ ok: true });
		expect(
			(await readChallenge(db, challengeId))?.groups.map((group) => group.id),
		).toEqual([h, k, a]);
	});

	it("refuses an order that is not the challenge's own groups, from a screen read before a change", async () => {
		const challengeId = await aChallenge("Stale group order");
		const k = await aGroup(challengeId, "Knowledge");
		const a = await aGroup(challengeId, "Attitude");
		const elsewhere = await aGroup(
			await aChallenge("Group order elsewhere"),
			"Skills",
		);

		for (const stale of [[k], [k, a, "gone"], [a, a], [k, elsewhere]]) {
			await expect(
				reorderChallengeGroups(db, { ...asUm, challengeId, groupIds: stale }),
			).resolves.toEqual({ ok: false, reason: "groups_changed" });
		}
		expect(
			(await readChallenge(db, challengeId))?.groups.map((group) => group.id),
		).toEqual([k, a]);
		await expect(
			reorderChallengeGroups(db, {
				...asUm,
				challengeId: "no-such-challenge",
				groupIds: [],
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});

	it("deletes a group, leaving its rows in the challenge, ungrouped", async () => {
		const { challengeId, rowIds } = await withRows("Group deleted", [
			"approached",
			"presented",
		]);
		const attitude = await aGroup(challengeId, "Attitude");
		const habits = await aGroup(challengeId, "Habits");
		await group(rowIds[0], attitude);
		await group(rowIds[1], habits);

		await expect(
			deleteChallengeGroup(db, { ...asUm, groupId: attitude }),
		).resolves.toEqual({ ok: true });

		const read = await readChallenge(db, challengeId);
		expect(read?.groups).toEqual([{ id: habits, name: "Habits" }]);
		expect(read?.rows.map((row) => [row.id, row.groupId])).toEqual([
			[rowIds[0], null],
			[rowIds[1], habits],
		]);
		await expect(
			deleteChallengeGroup(db, { ...asUm, groupId: attitude }),
		).resolves.toEqual({ ok: false, reason: "unknown_group" });
	});

	it("refuses to rename a group no challenge holds", async () => {
		await expect(
			renameChallengeGroup(db, {
				...asUm,
				groupId: "no-such-group",
				name: "X",
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_group" });
	});
});

describe("a row's group", () => {
	it("puts a row under one of its challenge's groups, and takes it back out", async () => {
		const { challengeId, rowIds } = await withRows("Row grouped", [
			"approached",
		]);
		const [rowId = ""] = rowIds;
		const skills = await aGroup(challengeId, "Skills");

		await expect(
			setChallengeRowGroup(db, { ...asUm, rowId, groupId: skills }),
		).resolves.toEqual({ ok: true });
		expect((await rowsOf(challengeId))[0]?.groupId).toBe(skills);

		await expect(
			setChallengeRowGroup(db, { ...asUm, rowId, groupId: null }),
		).resolves.toEqual({ ok: true });
		expect((await rowsOf(challengeId))[0]?.groupId).toBeNull();
	});

	it("leaves the activity in its own category everywhere else", async () => {
		const challengeId = await aChallenge("Post under Attitude");
		const post = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { activityTypeId: "post", variantIds: [] },
			...PLAIN,
		});
		if (!post.ok) throw new Error(post.reason);
		const attitude = await aGroup(challengeId, "Attitude");
		const before = await readComposerCatalogue(db);

		await setChallengeRowGroup(db, {
			...asUm,
			rowId: post.id,
			groupId: attitude,
		});

		await expect(readComposerCatalogue(db)).resolves.toEqual(before);
	});

	it("refuses another challenge's group, which would head a row on a page it is not on", async () => {
		const { challengeId, rowIds } = await withRows("Row kept home", [
			"approached",
		]);
		const [rowId = ""] = rowIds;
		const home = await aGroup(challengeId, "Knowledge");
		await setChallengeRowGroup(db, { ...asUm, rowId, groupId: home });
		const elsewhere = await aGroup(
			await aChallenge("Group elsewhere"),
			"Knowledge",
		);

		for (const groupId of [elsewhere, "no-such-group"]) {
			await expect(
				setChallengeRowGroup(db, { ...asUm, rowId, groupId }),
			).resolves.toEqual({ ok: false, reason: "group_not_on_challenge" });
		}
		expect((await rowsOf(challengeId))[0]?.groupId).toBe(home);
	});

	it("refuses a row no challenge holds", async () => {
		await expect(
			setChallengeRowGroup(db, {
				...asUm,
				rowId: "no-such-row",
				groupId: null,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_row" });
	});
});

/** the activities a category holds in the catalogue, as the composer reads them */
const catalogueUnder = async (categoryId: string) =>
	(await readComposerCatalogue(db)).find((held) => held.id === categoryId)
		?.activities ?? [];

describe("a row on an activity made on the spot", () => {
	it("makes the activity in the chosen category and bases the row on it, and an agent can log it", async () => {
		const challengeId = await aChallenge("Kapihan week");
		await setChallengeMembers(db, { ...asUm, challengeId, agentCodes: [ALEX] });

		const made = await addOnTheSpotRow(db, {
			...asUm,
			challengeId,
			activity: {
				categoryId: "advertisement",
				name: "Kapihan",
				recordedBy: "agent",
			},
			...PLAIN,
			pointsEach: 7,
		});
		if (!made.ok) throw new Error(made.reason);

		expect(await catalogueUnder("advertisement")).toContainEqual(
			expect.objectContaining({ id: made.activityTypeId, name: "Kapihan" }),
		);
		await expect(
			recordActivity(
				db,
				{
					agentCode: ALEX,
					date: "2026-04-02",
					recordedBy: "agent",
					what: { activityTypeId: made.activityTypeId },
				},
				"2026-04-30",
			),
		).resolves.toMatchObject({ ok: true });
		const read = await readChallenge(db, challengeId);
		expect(read?.rows).toMatchObject([
			{
				id: made.rowId,
				activityTypeId: made.activityTypeId,
				activityName: "Kapihan",
				pointsEach: 7,
			},
		]);
		expect(read?.score.members).toMatchObject([{ agentCode: ALEX, total: 7 }]);
	});

	it("holds the rule sent with it", async () => {
		const challengeId = await aChallenge("Kapihan Wednesdays");

		const made = await addOnTheSpotRow(db, {
			...asUm,
			challengeId,
			activity: {
				categoryId: "advertisement",
				name: "Kapihan Wednesday",
				recordedBy: "agent",
			},
			rule: { countDays: true },
			...PLAIN,
		});
		if (!made.ok) throw new Error(made.reason);

		expect(await rowsOf(challengeId)).toMatchObject([
			{
				id: made.rowId,
				variants: [],
				rule: { countDays: true, minApi: null },
			},
		]);
	});

	it("passes the catalogue's own refusals through, and adds no row", async () => {
		const challengeId = await aChallenge("On the spot refused");
		const [held] = await catalogueUnder("advertisement");
		if (held === undefined)
			throw new Error("expected an advertisement activity");
		const onTheSpot = (activity: { categoryId: string; name: string }) =>
			addOnTheSpotRow(db, {
				...asUm,
				challengeId,
				activity: { ...activity, recordedBy: "agent" },
				...PLAIN,
			});

		await expect(
			onTheSpot({ categoryId: "advertisement", name: held.name.toUpperCase() }),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: held.id, name: held.name },
		});
		await expect(
			onTheSpot({ categoryId: "no-such-category", name: "Kapihan" }),
		).resolves.toEqual({ ok: false, reason: "unknown_category" });
		expect(await rowsOf(challengeId)).toEqual([]);
	});

	it("makes no activity for a challenge no one holds", async () => {
		await expect(
			addOnTheSpotRow(db, {
				...asUm,
				challengeId: "no-such-challenge",
				activity: {
					categoryId: "productivity",
					name: "Orphaned",
					recordedBy: "agent",
				},
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
		expect(
			(await catalogueUnder("productivity")).map((offer) => offer.name),
		).not.toContain("Orphaned");
	});
});

describe("a challenge's first days from coded", () => {
	it("holds the days on the challenge and its summary, and clears them", async () => {
		const challengeId = await aChallenge("KASH first days");

		await expect(
			setChallengeFirstDays(db, { ...asUm, challengeId, days: 30 }),
		).resolves.toEqual({ ok: true });
		expect((await readChallenge(db, challengeId))?.firstDaysFromCoded).toBe(30);
		expect(
			(await readChallenges(db)).find((one) => one.id === challengeId),
		).toMatchObject({ firstDaysFromCoded: 30 });

		await setChallengeFirstDays(db, { ...asUm, challengeId, days: null });
		expect(
			(await readChallenge(db, challengeId))?.firstDaysFromCoded,
		).toBeNull();
	});

	it("refuses a challenge no one holds", async () => {
		await expect(
			setChallengeFirstDays(db, {
				...asUm,
				challengeId: "no-such-challenge",
				days: 30,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_challenge" });
	});
});

describe("the rookie kash passport, composed and scored", () => {
	const ROOKIE = "70200001";

	it("pays quotes on 5 different days and 1 point per 10 invites, inside the first 30 days", async () => {
		await db.insert(agent).values({
			agentCode: ROOKIE,
			name: "Rookie",
			appointmentDate: "2026-06-01",
		});
		const made = await createChallenge(db, {
			...asUm,
			title: "Rookie K.A.S.H Passport",
			startDate: "2026-06-01",
			endDate: "2026-07-31",
		});
		if (!made.ok) throw new Error(made.reason);
		const challengeId = made.id;
		await setChallengeFirstDays(db, { ...asUm, challengeId, days: 30 });
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [ROOKIE],
		});
		const quotes = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { activityTypeId: "unit-gc", variantIds: ["unit-gc-quote-thread"] },
			rule: { countDays: true, minApi: null },
			...PLAIN,
			pointsEach: 1,
			forEveryN: 5,
		});
		const invites = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "career-preview" },
			...PLAIN,
			pointsEach: 1,
			forEveryN: 10,
		});
		if (!quotes.ok || !invites.ok) throw new Error("expected two rows");

		const gc = (date: string, variantId: string) =>
			activityWriteFor({
				agentCode: ROOKIE,
				date,
				recordedBy: "agent",
				what: { activityTypeId: "unit-gc", variantIds: [variantId] },
			});
		// three quotes on day one are one day; 1 july is day 31; a question is not a quote
		await writeActivities(db, [
			...["01", "01", "01", "02", "03", "04", "05"].map((day) =>
				gc(`2026-06-${day}`, "unit-gc-quote-thread"),
			),
			gc("2026-07-01", "unit-gc-quote-thread"),
			gc("2026-06-06", "unit-gc-question-thread"),
		]);
		// signed up and previewed at the agent's table top the same day
		const signUp = async (
			id: string,
			signedUpOn: string,
			verified: boolean,
		) => {
			await db.insert(user).values({
				id,
				name: id,
				email: `${id}@example.test`,
				emailVerified: verified,
				role: "recruit",
				status: "active",
			});
			await db
				.insert(recruit)
				.values({ id, userId: id, invitedBy: ROOKIE, via: "qr", signedUpOn });
			await db.insert(recruitItem).values({
				recruitId: id,
				itemId: "career-preview-attended",
				doneOn: signedUpOn,
				via: "table-top",
			});
		};
		for (let n = 1; n <= 11; n++) await signUp(`kash-${n}`, "2026-06-10", true);
		await signUp("kash-unverified", "2026-06-10", false);
		await signUp("kash-day-32", "2026-07-02", true);

		const read = await readChallenge(db, challengeId);
		expect(read?.firstDaysFromCoded).toBe(30);
		expect(read?.score.members).toEqual([
			{
				agentCode: ROOKIE,
				rows: [
					{ rowId: quotes.id, count: 5, points: 1 },
					{ rowId: invites.id, count: 11, points: 1 },
				],
				total: 2,
			},
		]);
	});
});

describe("the list", () => {
	it("holds every challenge, the latest start first", async () => {
		const early = await createChallenge(db, {
			...asUm,
			title: "List early",
			startDate: "2025-01-01",
			endDate: "2025-01-31",
		});
		const late = await createChallenge(db, {
			...asUm,
			title: "List late",
			startDate: "2027-01-01",
			endDate: "2027-01-31",
		});
		if (!early.ok || !late.ok) throw new Error("expected two challenges");

		const list = await readChallenges(db);

		expect(list[0]).toEqual({
			id: late.id,
			title: "List late",
			startDate: "2027-01-01",
			endDate: "2027-01-31",
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
		});
		expect(list.at(-1)?.id).toBe(early.id);
	});
});

describe("the seat rule", () => {
	it("refuses an agent every write", async () => {
		const { challengeId, rowIds } = await withRows("Agent refused", [
			"approached",
		]);
		const rowId = rowIds[0] ?? "";
		const groupId = await aGroup(challengeId, "Knowledge");
		const asAgent = { actor: "agent" } as const;
		const refused = { ok: false, reason: "agent_seat" };

		const writes = [
			createChallenge(db, { ...asAgent, ...APRIL, title: "Mine" }),
			renameChallenge(db, { ...asAgent, challengeId, title: "Mine" }),
			rescheduleChallenge(db, {
				...asAgent,
				challengeId,
				today: BEFORE_APRIL,
				...APRIL,
			}),
			addChallengeRow(db, {
				...asAgent,
				challengeId,
				base: { funnelStep: "closed" },
				...PLAIN,
			}),
			editChallengeRow(db, {
				...asAgent,
				rowId,
				...PLAIN,
				pointsEach: 99,
				...UNNARROWED,
			}),
			reorderChallengeRows(db, { ...asAgent, challengeId, rowIds }),
			setChallengeMembers(db, { ...asAgent, challengeId, agentCodes: [ALEX] }),
			addChallengeMember(db, {
				...asAgent,
				challengeId,
				agentCode: ALEX,
				today: APRIL.startDate,
			}),
			setChallengeGoal(db, {
				...asAgent,
				challengeId,
				goal: { points: 1 },
			}),
			setChallengePrize(db, { ...asAgent, challengeId, prize: "Mine" }),
			setChallengeFirstDays(db, { ...asAgent, challengeId, days: 30 }),
			createChallengeGroup(db, { ...asAgent, challengeId, name: "Mine" }),
			renameChallengeGroup(db, { ...asAgent, groupId, name: "Mine" }),
			reorderChallengeGroups(db, {
				...asAgent,
				challengeId,
				groupIds: [groupId],
			}),
			setChallengeRowGroup(db, { ...asAgent, rowId, groupId }),
			addOnTheSpotRow(db, {
				...asAgent,
				challengeId,
				activity: {
					categoryId: "productivity",
					name: "Mine",
					recordedBy: "agent",
				},
				...PLAIN,
			}),
			deleteChallengeGroup(db, { ...asAgent, groupId }),
			deleteChallengeRow(db, { ...asAgent, rowId }),
			deleteChallenge(db, { ...asAgent, challengeId }),
		];
		for (const write of writes) await expect(write).resolves.toEqual(refused);

		const read = await readChallenge(db, challengeId);
		expect(read?.title).toBe("Agent refused");
		expect(read?.rows).toMatchObject([{ id: rowId, pointsEach: 5 }]);
		expect(read?.members).toEqual([]);
		expect(read).toMatchObject({
			goal: null,
			prize: null,
			firstDaysFromCoded: null,
			groups: [{ id: groupId, name: "Knowledge" }],
		});
		expect(read?.rows[0]?.groupId).toBeNull();
		expect(
			(await catalogueUnder("productivity")).map((offer) => offer.name),
		).not.toContain("Mine");
	});
});
