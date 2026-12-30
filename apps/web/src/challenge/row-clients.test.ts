import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityWriteFor, writeActivities } from "@/activity/activity.server";
import type { ClientStep } from "@/activity/funnels";
import { moveClient, startClient } from "@/clients/clients.server";
import { createDb, type Db } from "@/db/client";
import { activity, activityVariantChoice, agent, client } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	readMyClientsTabAs,
	readRowClientCounts,
} from "./challenge-clients.server";
import {
	addChallengeRow,
	createChallenge,
	editChallengeRow,
	type RowBase,
	readChallenge,
	setChallengeMembers,
} from "./compose-challenge.server";
import type { RowClient } from "./row-clients.server";
import { scoreChallenge } from "./score-challenge.server";
import { createChallengeFrom } from "./start-challenge.server";

/**
 * one d1 for the file, so each test composes a challenge of its own and its own agents, and reads
 * back only those. the um's counts read the unit's whole book, so that test clears the clients first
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

const asUm = { actor: "um" } as const;

/** the dials a row carries when a test is not about them */
const PLAIN = {
	pointsEach: 30,
	forEveryN: null,
	dailyCap: null,
	totalCap: null,
} as const;

/** a client condition of every kind off, for a test to set one of */
const NO_CLIENT = {
	occupationId: null,
	reachedStep: null,
	neverStep: null,
	idleDays: null,
} as const;

let codes = 0;

/** a fresh agent per test, so one test's clients never reach another's reads */
async function anAgent() {
	codes += 1;
	const agentCode = `7500${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode });
	return agentCode;
}

async function aChallenge(
	title: string,
	window = { startDate: "2026-05-01", endDate: "2026-05-31" },
) {
	const made = await createChallenge(db, { ...asUm, ...window, title });
	if (!made.ok) throw new Error(made.reason);
	return made.id;
}

const rowsOf = async (challengeId: string) =>
	(await readChallenge(db, challengeId))?.rows ?? [];

describe("a row's client conditions", () => {
	it("reads back the conditions a client-step row was added with", async () => {
		const challengeId = await aChallenge("Back to the doctors");
		const conditions = {
			occupationId: "doctor",
			reachedStep: "presented",
			neverStep: "closed",
			idleDays: 60,
		} as const;

		const row = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "submitted" },
			client: conditions,
			...PLAIN,
		});
		if (!row.ok) throw new Error(row.reason);

		expect(await rowsOf(challengeId)).toMatchObject([
			{ id: row.id, client: conditions },
		]);
	});

	it("refuses client conditions on a base no client moves through, and adds no row", async () => {
		const challengeId = await aChallenge("Doctors on the wrong base");
		const doctors = { ...NO_CLIENT, occupationId: "doctor" };

		const bases: RowBase[] = [
			{ funnelStep: "approached" },
			{ funnelStep: "issued" },
			{ funnelStep: "career-preview" },
			{ activityTypeId: "post", variantIds: [] },
		];
		for (const base of bases) {
			await expect(
				addChallengeRow(db, {
					...asUm,
					challengeId,
					base,
					client: doctors,
					...PLAIN,
				}),
			).resolves.toEqual({ ok: false, reason: "client_not_on_client_step" });
		}
		expect(await rowsOf(challengeId)).toEqual([]);
	});

	it("refuses an occupation the unit's list does not hold", async () => {
		const challengeId = await aChallenge("Back to the dentists");

		await expect(
			addChallengeRow(db, {
				...asUm,
				challengeId,
				base: { funnelStep: "submitted" },
				client: { ...NO_CLIENT, occupationId: "dentist" },
				...PLAIN,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_occupation" });
		expect(await rowsOf(challengeId)).toEqual([]);
	});

	it("replaces the conditions on an edit, keeps them when the edit leaves them out, and clears them on null", async () => {
		const challengeId = await aChallenge("Nurses, then doctors");
		const row = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "closed" },
			client: { ...NO_CLIENT, occupationId: "nurse" },
			...PLAIN,
		});
		if (!row.ok) throw new Error(row.reason);
		const edit = {
			...asUm,
			rowId: row.id,
			...PLAIN,
			variantIds: [],
			rule: { countDays: false, minApi: null },
		};
		const doctorsIdle = { ...NO_CLIENT, occupationId: "doctor", idleDays: 30 };

		await expect(
			editChallengeRow(db, { ...edit, client: doctorsIdle }),
		).resolves.toEqual({ ok: true });
		expect(await rowsOf(challengeId)).toMatchObject([{ client: doctorsIdle }]);

		await editChallengeRow(db, { ...edit, pointsEach: 40 });
		expect(await rowsOf(challengeId)).toMatchObject([
			{ pointsEach: 40, client: doctorsIdle },
		]);

		await editChallengeRow(db, { ...edit, client: null });
		expect(await rowsOf(challengeId)).toMatchObject([{ client: null }]);
	});

	it("refuses conditions on an edit of a row no client moves through", async () => {
		const challengeId = await aChallenge("Approaches, then doctors");
		const row = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "approached" },
			...PLAIN,
		});
		if (!row.ok) throw new Error(row.reason);
		const edit = {
			...asUm,
			rowId: row.id,
			...PLAIN,
			variantIds: [],
			rule: { countDays: false, minApi: null },
		};

		await expect(
			editChallengeRow(db, {
				...edit,
				client: { ...NO_CLIENT, reachedStep: "presented" },
			}),
		).resolves.toEqual({ ok: false, reason: "client_not_on_client_step" });
		expect(await rowsOf(challengeId)).toMatchObject([{ client: null }]);
	});

	it("goes with the row into a challenge copied from this one", async () => {
		const challengeId = await aChallenge("Back to the doctors, May");
		const conditions = {
			occupationId: "doctor",
			reachedStep: "presented",
			neverStep: "closed",
			idleDays: 60,
		} as const;
		await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "submitted" },
			client: conditions,
			...PLAIN,
		});
		await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "presented" },
			...PLAIN,
		});

		const copy = await createChallengeFrom(db, {
			...asUm,
			title: "Back to the doctors, June",
			startDate: "2026-06-01",
			endDate: "2026-06-30",
			source: { challengeId },
		});
		if (!copy.ok) throw new Error(copy.reason);

		expect(await rowsOf(copy.id)).toMatchObject([
			{ funnelStep: "submitted", client: conditions },
			{ funnelStep: "presented", client: null },
		]);
	});
});

/**
 * a client of the agent's, with their moves on the days given. the job is an id on the unit's list,
 * or one typed under *Other*
 */
async function aClient(
	agentCode: string,
	occupation: string | { typed: string } | null,
	moves: [ClientStep, string][] = [],
) {
	const { id } = await startClient(db, {
		agentCode,
		alias: `client ${crypto.randomUUID().slice(0, 8)}`,
		...(typeof occupation === "string"
			? { occupationId: occupation }
			: { occupationOther: occupation?.typed }),
	});
	await moveOn(agentCode, id, moves);
	return id;
}

const moveOn = (
	agentCode: string,
	clientId: string,
	moves: [ClientStep, string][],
) =>
	writeActivities(
		db,
		moves.map(([funnelStep, date]) =>
			activityWriteFor({
				agentCode,
				date,
				what: { funnelStep, clientId },
				recordedBy: "client_move",
			}),
		),
	);

/** a may challenge scoring one row on the step, paying for the clients the conditions name */
async function oneRowChallenge(
	agentCode: string,
	funnelStep: ClientStep,
	client: RowClient,
) {
	const challengeId = await aChallenge(`${funnelStep} ${agentCode}`);
	const row = await addChallengeRow(db, {
		...asUm,
		challengeId,
		base: { funnelStep },
		client,
		...PLAIN,
	});
	if (!row.ok) throw new Error(row.reason);
	await setChallengeMembers(db, {
		...asUm,
		challengeId,
		agentCodes: [agentCode],
	});
	return challengeId;
}

/** the one member's count on the one row */
const countOf = async (challengeId: string) =>
	(await scoreChallenge(db, challengeId))?.members[0]?.rows[0]?.count;

describe("scoring a row on client history", () => {
	it("counts a doctor's submission and not a teacher's", async () => {
		const alex = await anAgent();
		const challengeId = await oneRowChallenge(alex, "submitted", {
			...NO_CLIENT,
			occupationId: "doctor",
		});
		await aClient(alex, "doctor", [["submitted", "2026-05-10"]]);
		await aClient(alex, "teacher", [["submitted", "2026-05-11"]]);

		expect(await countOf(challengeId)).toBe(1);
	});

	it("counts a client presented before the start, and not one presented first inside the window", async () => {
		const alex = await anAgent();
		const challengeId = await oneRowChallenge(alex, "submitted", {
			...NO_CLIENT,
			reachedStep: "presented",
		});
		await aClient(alex, null, [
			["presented", "2026-04-30"],
			["submitted", "2026-05-10"],
		]);
		await aClient(alex, null, [
			["presented", "2026-05-01"],
			["submitted", "2026-05-12"],
		]);

		expect(await countOf(challengeId)).toBe(1);
	});

	it("counts a client who had got as far as closed before the start, and not one only presented by then", async () => {
		const alex = await anAgent();
		const challengeId = await oneRowChallenge(alex, "submitted", {
			...NO_CLIENT,
			reachedStep: "closed",
		});
		await aClient(alex, null, [
			["presented", "2026-04-02"],
			["closed", "2026-04-20"],
			["submitted", "2026-05-10"],
		]);
		await aClient(alex, null, [
			["presented", "2026-04-02"],
			["closed", "2026-05-02"],
			["submitted", "2026-05-12"],
		]);

		expect(await countOf(challengeId)).toBe(1);
	});

	it("counts a client presented and never closed before the start, and not one closed before it", async () => {
		const alex = await anAgent();
		const challengeId = await oneRowChallenge(alex, "submitted", {
			...NO_CLIENT,
			neverStep: "closed",
		});
		await aClient(alex, null, [
			["presented", "2026-03-02"],
			["submitted", "2026-05-10"],
		]);
		await aClient(alex, null, [
			["presented", "2026-03-02"],
			["closed", "2026-04-20"],
			["submitted", "2026-05-12"],
		]);

		expect(await countOf(challengeId)).toBe(1);
	});

	it("counts a client whose last move was 61 days before the start under 60 idle days, and not 59", async () => {
		const alex = await anAgent();
		const challengeId = await oneRowChallenge(alex, "closed", {
			...NO_CLIENT,
			idleDays: 60,
		});
		// may 1 less 61 days, and less 59
		await aClient(alex, null, [
			["presented", "2026-03-01"],
			["closed", "2026-05-10"],
		]);
		await aClient(alex, null, [
			["presented", "2026-03-03"],
			["closed", "2026-05-12"],
		]);

		expect(await countOf(challengeId)).toBe(1);
	});

	it("matches no history condition on a client first met inside the window, but their occupation still", async () => {
		const alex = await anAgent();
		const neverClosed = await oneRowChallenge(alex, "presented", {
			...NO_CLIENT,
			neverStep: "closed",
		});
		const doctors = await oneRowChallenge(alex, "presented", {
			...NO_CLIENT,
			occupationId: "doctor",
		});
		await aClient(alex, "doctor", [["presented", "2026-05-04"]]);

		expect(await countOf(neverClosed)).toBe(0);
		expect(await countOf(doctors)).toBe(1);
	});
});

describe("back to the doctors", () => {
	it("composes both of the board's rows and pays only a doctor presented before march, never closed and idle two months", async () => {
		const alex = await anAgent();
		const mia = await anAgent();
		const challengeId = await aChallenge("Back to the doctors · May");
		const doctor = { ...NO_CLIENT, occupationId: "doctor" };
		const presentedAgain = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "presented" },
			client: { ...doctor, reachedStep: "presented" },
			...PLAIN,
			pointsEach: 10,
		});
		const submitted = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "submitted" },
			client: {
				...doctor,
				reachedStep: "presented",
				neverStep: "closed",
				idleDays: 60,
			},
			...PLAIN,
			pointsEach: 30,
		});
		if (!presentedAgain.ok || !submitted.ok) throw new Error("not composed");
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [alex, mia],
		});
		const drMango = await aClient(alex, "doctor", [
			["presented", "2026-02-20"],
		]);
		const drClosed = await aClient(alex, "doctor", [
			["presented", "2026-02-20"],
			["closed", "2026-02-25"],
		]);
		const nurse = await aClient(mia, "nurse", [["presented", "2026-02-20"]]);
		const drRecent = await aClient(mia, "doctor", [
			["presented", "2026-04-10"],
		]);

		// the window's moves as the client's page makes them, each on its own day
		const may = "2026-05-20";
		for (const [agentCode, clientId, date] of [
			[alex, drMango, "2026-05-10"],
			[alex, drClosed, "2026-05-12"],
			[mia, nurse, "2026-05-15"],
			[mia, drRecent, "2026-05-16"],
		] as const) {
			const moved = await moveClient(
				db,
				{ agentCode, clientId, step: "submitted", date },
				may,
			);
			if (!moved.ok) throw new Error(moved.reason);
		}

		const score = await scoreChallenge(db, challengeId);
		expect(score?.members).toEqual(
			expect.arrayContaining([
				{
					agentCode: alex,
					rows: [
						{ rowId: presentedAgain.id, count: 0, points: 0 },
						{ rowId: submitted.id, count: 1, points: 30 },
					],
					total: 30,
				},
				{
					agentCode: mia,
					rows: [
						{ rowId: presentedAgain.id, count: 0, points: 0 },
						{ rowId: submitted.id, count: 0, points: 0 },
					],
					total: 0,
				},
			]),
		);
	});
});

describe("the agent's clients, filtered to a challenge", () => {
	/** may's challenge read on a day inside it */
	const TODAY = "2026-05-20";

	it("lists only the agent's own clients the row pays for, each with the row's worth", async () => {
		const alex = await anAgent();
		const mia = await anAgent();
		const challengeId = await aChallenge("Doctors, filtered");
		const row = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "submitted" },
			client: {
				...NO_CLIENT,
				occupationId: "doctor",
				reachedStep: "presented",
			},
			...PLAIN,
		});
		if (!row.ok) throw new Error(row.reason);
		await setChallengeMembers(db, {
			...asUm,
			challengeId,
			agentCodes: [alex, mia],
		});
		const drMango = await aClient(alex, "doctor", [
			["presented", "2026-03-02"],
		]);
		await aClient(alex, "teacher", [["presented", "2026-03-02"]]);
		await aClient(mia, "doctor", [["presented", "2026-03-02"]]);

		const tab = await readMyClientsTabAs(
			db,
			{ agentCode: alex, role: "agent" },
			challengeId,
			TODAY,
		);

		expect(tab.challenges).toEqual([
			{ id: challengeId, title: "Doctors, filtered" },
		]);
		expect(tab.filter).toEqual({
			challengeId,
			title: "Doctors, filtered",
			clients: [
				expect.objectContaining({
					id: drMango,
					occupation: "doctor",
					rows: [
						{
							rowId: row.id,
							step: "submitted",
							pointsEach: PLAIN.pointsEach,
							forEveryN: null,
						},
					],
				}),
			],
		});
		expect(tab.clients).toHaveLength(2);
	});

	it("has no filter for a challenge the agent is not in, one not running, or one no row of which reads history", async () => {
		const alex = await anAgent();
		const mia = await anAgent();
		const doctors = { ...NO_CLIENT, occupationId: "doctor" };
		const miasOwn = await oneRowChallenge(mia, "submitted", doctors);
		const april = await aChallenge("April doctors", {
			startDate: "2026-04-01",
			endDate: "2026-04-30",
		});
		await addChallengeRow(db, {
			...asUm,
			challengeId: april,
			base: { funnelStep: "submitted" },
			client: doctors,
			...PLAIN,
		});
		await setChallengeMembers(db, {
			...asUm,
			challengeId: april,
			agentCodes: [alex],
		});
		const anyClient = await aChallenge("Any client");
		await addChallengeRow(db, {
			...asUm,
			challengeId: anyClient,
			base: { funnelStep: "submitted" },
			...PLAIN,
		});
		await setChallengeMembers(db, {
			...asUm,
			challengeId: anyClient,
			agentCodes: [alex],
		});
		await aClient(alex, "doctor", [["presented", "2026-03-02"]]);
		const asAlex = { agentCode: alex, role: "agent" } as const;

		for (const challengeId of [
			miasOwn,
			april,
			anyClient,
			crypto.randomUUID(),
		]) {
			const tab = await readMyClientsTabAs(db, asAlex, challengeId, TODAY);
			expect(tab.filter).toBeNull();
			expect(tab.challenges).toEqual([]);
			expect(tab.clients).toHaveLength(1);
		}
	});
});

describe("the um's counts on a challenge's client rows", () => {
	it("counts the unit's matching clients, who holds them and their jobs, and names no client", async () => {
		// the unit's whole book is counted, so this test reads only the clients it makes
		await db.batch([
			db.delete(activityVariantChoice),
			db.delete(activity),
			db.delete(client),
		]);
		const alex = await anAgent();
		const mia = await anAgent();
		const challengeId = await aChallenge("Presented, never closed");
		const neverClosed = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "submitted" },
			client: { ...NO_CLIENT, neverStep: "closed" },
			...PLAIN,
		});
		const anyClient = await addChallengeRow(db, {
			...asUm,
			challengeId,
			base: { funnelStep: "presented" },
			...PLAIN,
		});
		if (!neverClosed.ok || !anyClient.ok) throw new Error("not composed");
		await aClient(alex, "doctor", [["presented", "2026-03-02"]]);
		await aClient(alex, "doctor", [["presented", "2026-04-02"]]);
		await aClient(mia, { typed: "seaman" }, [["presented", "2026-03-02"]]);
		await aClient(mia, "ofw", [["presented", "2026-03-02"]]);
		await aClient(mia, null, [["presented", "2026-03-02"]]);
		await aClient(mia, "doctor", [
			["presented", "2026-03-02"],
			["closed", "2026-03-09"],
		]);
		await aClient(mia, "doctor");

		const counts = await readRowClientCounts(db, challengeId);

		expect(counts).toEqual([
			{
				rowId: neverClosed.id,
				clients: 5,
				agents: 2,
				occupations: [
					{ occupation: "doctor", clients: 2 },
					{ occupation: "OFW", clients: 1 },
					{ occupation: "seaman", clients: 1 },
					{ occupation: null, clients: 1 },
				],
			},
		]);
		expect(JSON.stringify(counts)).not.toMatch(/alias|client [0-9a-f]{8}/);
	});
});
