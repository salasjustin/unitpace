import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { closeSeat } from "@/auth/seats.server";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	carrierSnapshot,
	napRow,
	plan,
	policyDetail,
	snapshotAgent,
	user,
} from "@/db/schema";
import { readRankField } from "@/rank/rank-field.server";
import { findMember } from "@/team/members";
import { readUnitTeam } from "@/team/team.server";
import { startD1 } from "@/testing/d1";
import {
	addChosenAgents,
	addChosenPlans,
	importAgentList,
	importNap,
	importPoliciesIssued,
	saveChoices,
} from "./import.server";
import { readImportContext } from "./import-context.server";
import type { AgentListImportPayload, NapImportPayload } from "./import-inputs";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(napRow),
		db.delete(policyDetail),
		db.delete(snapshotAgent),
		db.delete(carrierSnapshot),
		db.delete(plan),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(user).values({
		id: UM,
		name: "REYES, MARIA CLARA",
		email: "um@example.com",
		role: "um",
		status: "active",
	});
});

const UM = "seat-um";
const CODE = "70100001";
const AT = new Date("2026-09-18T02:00:00.000Z");

/** a seat carrying a code, appointed long before any pull under test unless `dates` says otherwise */
const seat = async (
	agentCode: string,
	dates: { appointmentDate?: string; terminationDate?: string } = {
		appointmentDate: "2020-11-05",
	},
) => {
	await db.insert(agent).values({ agentCode, ...dates });
	await db.insert(user).values({
		id: `seat-${agentCode}`,
		name: `AGENT ${agentCode}`,
		email: `${agentCode}@example.com`,
		role: "agent",
		status: "active",
		agentCode,
	});
};

/** closeSeat reaches `db` alone; the rest of AuthDeps is createAuth's, and it never runs here */
const umDeps = () => ({
	db,
	env: {
		DB: d1.d1,
		BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
		BETTER_AUTH_URL: "http://localhost:3000",
	},
});

const storedDates = async (agentCode: string) => {
	const [row] = await db
		.select({
			appointmentDate: agent.appointmentDate,
			terminationDate: agent.terminationDate,
		})
		.from(agent)
		.where(eq(agent.agentCode, agentCode));
	return row;
};

const header = (from: string, to: string) => ({
	pullerCode: CODE,
	pullerName: "REYES, MARIA CLARA",
	branch: "MAKATI",
	coverage: { from, to },
});

type WireRow = NapImportPayload["rows"][number];

const row = (
	over: Partial<WireRow> & Pick<WireRow, "policyNumber" | "transactionDate">,
): WireRow => ({
	accountType: "IS",
	contractTypeCode: "RLP",
	agentCode: CODE,
	agentName: "AGENT 70100001",
	api: 60000,
	ccCredit: 1,
	...over,
});

const ISSUED = row({ policyNumber: "10000001", transactionDate: "2026-09-04" });

/** the successful half, for a test whose subject is what landed rather than the refusal */
async function imported(payload: NapImportPayload, at = AT) {
	const result = await importNap(db, payload, UM, at);
	if (!result.ok) throw new Error(`refused: ${result.reason}`);
	return result;
}

it("lands a first pull: the snapshot, the codes it covered, and its rows", async () => {
	await seat(CODE);

	const result = await importNap(
		db,
		{
			header: header("2026-01-01", "2026-09-18"),
			rows: [ISSUED],
			products: [],
		},
		UM,
		AT,
	);

	expect(result).toMatchObject({
		ok: true,
		applied: { added: ["10000001"], updated: [], removed: [] },
	});
	const [snapshot] = await db.select().from(carrierSnapshot);
	expect(snapshot).toMatchObject({
		reportType: "NAP",
		pullerCode: CODE,
		pullerName: "REYES, MARIA CLARA",
		branch: "MAKATI",
		coverageFrom: "2026-01-01",
		coverageTo: "2026-09-18",
		importedBy: UM,
		importedAt: AT,
	});
	expect(await db.select().from(snapshotAgent)).toEqual([
		{ snapshotId: snapshot?.id, agentCode: CODE },
	]);
	expect(await db.select().from(napRow)).toEqual([
		{ ...ISSUED, snapshotId: snapshot?.id },
	]);
});

it("re-imports the same file onto its own snapshot, leaving the rows where they are", async () => {
	await seat(CODE);
	const pull: NapImportPayload = {
		header: header("2026-01-01", "2026-09-18"),
		rows: [ISSUED],
		products: [],
	};
	const first = await imported(pull);

	const again = await imported(pull, new Date("2026-09-19T02:00:00.000Z"));

	expect(again).toMatchObject({
		snapshotId: first.snapshotId,
		applied: { added: [], updated: [], removed: [] },
	});
	const snapshots = await db.select().from(carrierSnapshot);
	expect(snapshots).toHaveLength(1);
	expect(snapshots[0]?.importedAt).toEqual(
		new Date("2026-09-19T02:00:00.000Z"),
	);
	// the rows still point at the id that never moved: neither duplicated nor orphaned
	expect(await db.select().from(napRow)).toEqual([
		{ ...ISSUED, snapshotId: first.snapshotId },
	]);
	expect(await db.select().from(snapshotAgent)).toEqual([
		{ snapshotId: first.snapshotId, agentCode: CODE },
	]);
});

it("takes a later pull's new month and leaves a month the earlier pull closed alone", async () => {
	await seat(CODE);
	const july = row({ policyNumber: "10000060", transactionDate: "2026-07-04" });
	const october = row({
		policyNumber: "10000090",
		transactionDate: "2026-10-02",
	});
	const first = await imported({
		header: header("2026-01-01", "2026-09-18"),
		rows: [july, ISSUED],
		products: [],
	});

	// october's pull drops july's row; july froze at the end of august, so the drop is named only
	const later = await imported({
		header: header("2026-01-01", "2026-10-05"),
		rows: [ISSUED, october],
		products: [],
	});

	expect(later).toMatchObject({
		applied: { added: ["10000090"], updated: [], removed: [] },
		frozen: [
			{ month: "2026-07", agentCode: CODE, policyNumbers: ["10000060"] },
		],
	});
	expect(await db.select().from(carrierSnapshot)).toHaveLength(2);
	const stored = await db.select().from(napRow);
	expect(stored).toEqual(
		expect.arrayContaining([
			{ ...july, snapshotId: first.snapshotId },
			{ ...ISSUED, snapshotId: first.snapshotId },
			{ ...october, snapshotId: later.snapshotId },
		]),
	);
	expect(stored).toHaveLength(3);
});

it("writes nothing at all for a pull older than the newest of its coverage year", async () => {
	await seat(CODE);
	await imported({
		header: header("2026-01-01", "2026-09-18"),
		rows: [ISSUED],
		products: [],
	});
	const before = await db.select().from(napRow);

	const refused = await importNap(
		db,
		{
			header: header("2026-01-01", "2026-09-11"),
			rows: [row({ policyNumber: "10000099", transactionDate: "2026-09-02" })],
			products: [],
		},
		UM,
		AT,
	);

	expect(refused).toEqual({
		ok: false,
		reason: "stale-pull",
		pullDate: "2026-09-11",
		newest: "2026-09-18",
	});
	expect(await db.select().from(carrierSnapshot)).toHaveLength(1);
	expect(await db.select().from(napRow)).toEqual(before);
});

it("names a product code no plan claims, adds none, and stops naming it once one does", async () => {
	await seat(CODE);
	const term = { contractTypeCode: "RLP", fullName: "PRULife Your Term" };
	const link = { contractTypeCode: "PLPP", fullName: "PRULink Protect Plus" };
	const pull: NapImportPayload = {
		header: header("2026-01-01", "2026-09-18"),
		rows: [ISSUED],
		products: [term, link],
	};

	const first = await imported(pull);

	expect(first.unclaimedProducts).toEqual([term, link]);
	// adding a plan is the um's own action on a later screen; the import never writes one
	expect(await db.select().from(plan)).toEqual([]);

	await db.insert(plan).values({ napCode: "RLP", fullName: term.fullName });
	const again = await imported(pull);

	expect(again.unclaimedProducts).toEqual([link]);
});

it("stores a policies issued pull on its own snapshot, speaking for no agent", async () => {
	const result = await importPoliciesIssued(
		db,
		{
			header: header("2020-11-05", "2026-09-18"),
			rows: [
				{ policyNumber: "10000001", modalPremium: 5000, sumAssured: 600000 },
			],
		},
		UM,
		AT,
	);

	expect(result).toMatchObject({ stored: 1 });
	const [snapshot] = await db.select().from(carrierSnapshot);
	expect(snapshot).toMatchObject({
		reportType: "POLICIES_ISSUED",
		coverageFrom: "2020-11-05",
		coverageTo: "2026-09-18",
		importedBy: UM,
	});
	// no agent code column on this report: it speaks for nobody, so it covers nobody
	expect(await db.select().from(snapshotAgent)).toEqual([]);
	expect(await db.select().from(policyDetail)).toEqual([
		{
			policyNumber: "10000001",
			modalPremium: 5000,
			sumAssured: 600000,
			snapshotId: snapshot?.id,
		},
	]);
});

it("re-imports a policies issued file onto its own snapshot, replacing the figures", async () => {
	const pull = (modalPremium: number) => ({
		header: header("2020-11-05", "2026-09-18"),
		rows: [{ policyNumber: "10000001", modalPremium, sumAssured: 600000 }],
	});
	const first = await importPoliciesIssued(db, pull(5000), UM, AT);

	await importPoliciesIssued(db, pull(5500), UM, AT);

	expect(await db.select().from(carrierSnapshot)).toHaveLength(1);
	expect(await db.select().from(policyDetail)).toEqual([
		{
			policyNumber: "10000001",
			modalPremium: 5500,
			sumAssured: 600000,
			snapshotId: first.snapshotId,
		},
	]);
});

const OTHER = "70100002";

type AgentWireRow = AgentListImportPayload["rows"][number];

const listed = (
	over: Partial<AgentWireRow> & Pick<AgentWireRow, "agentCode">,
): AgentWireRow => ({
	agentName: `AGENT ${over.agentCode}`,
	dateAppointed: "2021-09-06",
	dateTerminated: null,
	...over,
});

/** the window that reaches back past the earliest appointment — the only one prism answers */
const FULL = header("2020-11-05", "2026-09-18");

/** the successful half, for a test whose subject is what landed rather than the refusal */
async function importedList(payload: AgentListImportPayload, at = AT) {
	const result = await importAgentList(db, payload, UM, at);
	if (!result.ok) throw new Error(`refused: ${result.reason}`);
	return result;
}

it("fills both dates onto the seats a first agent list names", async () => {
	await seat(CODE, {});
	await seat(OTHER, {});

	const result = await importAgentList(
		db,
		{
			header: FULL,
			rows: [
				listed({ agentCode: CODE }),
				listed({
					agentCode: OTHER,
					dateAppointed: "2022-03-01",
					dateTerminated: "2025-10-15",
				}),
			],
		},
		UM,
		AT,
	);

	expect(result).toMatchObject({
		ok: true,
		unknownAgentCodes: [],
		updated: [
			{
				agentCode: CODE,
				appointmentDate: { from: null, to: "2021-09-06" },
			},
			{
				agentCode: OTHER,
				appointmentDate: { from: null, to: "2022-03-01" },
				terminationDate: { from: null, to: "2025-10-15" },
			},
		],
	});
	expect(await storedDates(CODE)).toEqual({
		appointmentDate: "2021-09-06",
		terminationDate: null,
	});
	expect(await storedDates(OTHER)).toEqual({
		appointmentDate: "2022-03-01",
		terminationDate: "2025-10-15",
	});
	const [snapshot] = await db.select().from(carrierSnapshot);
	expect(snapshot).toMatchObject({
		reportType: "AGENT_LIST",
		coverageFrom: "2020-11-05",
		coverageTo: "2026-09-18",
		importedBy: UM,
		importedAt: AT,
	});
	expect(await db.select().from(snapshotAgent)).toEqual([
		{ snapshotId: snapshot?.id, agentCode: CODE },
		{ snapshotId: snapshot?.id, agentCode: OTHER },
	]);
});

it("names a code no seat carries, creates nothing for it, and still covers it", async () => {
	await seat(CODE, {});
	const before = await db.select().from(user);

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE }), listed({ agentCode: "70199999" })],
	});

	expect(result.unknownAgentCodes).toEqual(["70199999"]);
	// opening Team is the um's own action: the import never invites a seat
	expect(await db.select().from(user)).toHaveLength(before.length);
	// covered all the same — the file spoke for the code, whether or not the unit has the seat
	expect(
		(await db.select().from(snapshotAgent)).map((row) => row.agentCode),
	).toEqual([CODE, "70199999"]);
});

it("leaves a seat the file never names completely alone", async () => {
	await seat(CODE, {});
	await seat(OTHER, {
		appointmentDate: "2019-01-14",
		terminationDate: "2024-06-30",
	});
	const before = await storedDates(OTHER);

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE })],
	});

	// absence is not an event: a missing agent is never read as terminated (spec/import.md §Roster)
	expect(result.updated.map((change) => change.agentCode)).toEqual([CODE]);
	expect(await storedDates(OTHER)).toEqual(before);
});

it("takes a later pull's termination date over the stored one, naming the move", async () => {
	await seat(CODE, {});
	await importedList({ header: FULL, rows: [listed({ agentCode: CODE })] });

	const later = await importedList({
		header: header("2020-11-05", "2026-09-25"),
		rows: [listed({ agentCode: CODE, dateTerminated: "2026-08-31" })],
	});

	expect(later.updated).toEqual([
		{ agentCode: CODE, terminationDate: { from: null, to: "2026-08-31" } },
	]);
	expect(await storedDates(CODE)).toEqual({
		appointmentDate: "2021-09-06",
		terminationDate: "2026-08-31",
	});
	expect(await db.select().from(carrierSnapshot)).toHaveLength(2);
});

it("keeps a termination date the file reports blank, and reports no move", async () => {
	// the um closed this seat today; pru's list still carries the agent with the cell empty
	await seat(CODE, {
		appointmentDate: "2021-09-06",
		terminationDate: "2026-09-18",
	});

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE })],
	});

	expect(result.updated).toEqual([]);
	expect(await storedDates(CODE)).toEqual({
		appointmentDate: "2021-09-06",
		terminationDate: "2026-09-18",
	});
});

it("takes the file's termination date where it falls before the stored one", async () => {
	await seat(CODE, {
		appointmentDate: "2021-09-06",
		terminationDate: "2026-09-18",
	});

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE, dateTerminated: "2026-08-31" })],
	});

	expect(result.updated).toEqual([
		{
			agentCode: CODE,
			terminationDate: { from: "2026-09-18", to: "2026-08-31" },
		},
	]);
	expect((await storedDates(CODE))?.terminationDate).toBe("2026-08-31");
});

it("keeps the stored termination date where the file's falls after it", async () => {
	await seat(CODE, {
		appointmentDate: "2021-09-06",
		terminationDate: "2026-08-31",
	});

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE, dateTerminated: "2026-09-18" })],
	});

	expect(result.updated).toEqual([]);
	expect((await storedDates(CODE))?.terminationDate).toBe("2026-08-31");
});

it("takes the file's appointment date over a stored one it falls after", async () => {
	// no whichever-comes-first rule governs appointment: the carrier owns the fact outright
	await seat(CODE, { appointmentDate: "2021-09-06" });

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE, dateAppointed: "2022-03-01" })],
	});

	expect(result.updated).toEqual([
		{
			agentCode: CODE,
			appointmentDate: { from: "2021-09-06", to: "2022-03-01" },
		},
	]);
	expect((await storedDates(CODE))?.appointmentDate).toBe("2022-03-01");
});

it("keeps a seat the um closed on the team table as delisted, and off the ranking field", async () => {
	await seat(CODE, { appointmentDate: "2021-09-06" });
	await closeSeat(umDeps(), `seat-${CODE}`, "2026-08-31");

	// pru has not terminated the agent on its own list yet, so the cell is still empty
	await importedList({ header: FULL, rows: [listed({ agentCode: CODE })] });

	const today = "2026-09-18";
	expect((await storedDates(CODE))?.terminationDate).toBe("2026-08-31");
	expect(
		findMember((await readUnitTeam(db, today)).directs, CODE)?.delistedOn,
	).toBe("2026-08-31");
	const field = await readRankField(db, { start: "2026-09-01", end: today });
	expect(field.seats.map((ranked) => ranked.agentCode)).toEqual([]);
});

it("re-imports one agent list onto its own snapshot, moving no date twice", async () => {
	await seat(CODE, {});
	const pull = {
		header: FULL,
		rows: [listed({ agentCode: CODE, dateTerminated: "2025-10-15" })],
	};
	const first = await importedList(pull);

	const again = await importedList(pull, new Date("2026-09-19T02:00:00.000Z"));

	expect(again.snapshotId).toBe(first.snapshotId);
	// the dates already agree with the file, so the second import moves nothing
	expect(again.updated).toEqual([]);
	expect(await storedDates(CODE)).toEqual({
		appointmentDate: "2021-09-06",
		terminationDate: "2025-10-15",
	});
	const snapshots = await db.select().from(carrierSnapshot);
	expect(snapshots).toHaveLength(1);
	expect(snapshots[0]?.importedAt).toEqual(
		new Date("2026-09-19T02:00:00.000Z"),
	);
	expect(await db.select().from(snapshotAgent)).toEqual([
		{ snapshotId: first.snapshotId, agentCode: CODE },
	]);
});

it("leaves the inactive tag where it is when an agent list moves the dates of a tagged agent", async () => {
	await seat(CODE, {});
	await db
		.update(agent)
		.set({ inactiveSince: "2026-09-10" })
		.where(eq(agent.agentCode, CODE));

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE, dateTerminated: "2026-09-30" })],
	});

	// the import did act on the agent, so the tag surviving is not an untouched row
	expect(result.updated).toEqual([
		{
			agentCode: CODE,
			appointmentDate: { from: null, to: "2021-09-06" },
			terminationDate: { from: null, to: "2026-09-30" },
		},
	]);
	const [stored] = await db
		.select({ inactiveSince: agent.inactiveSince })
		.from(agent)
		.where(eq(agent.agentCode, CODE));
	expect(stored?.inactiveSince).toBe("2026-09-10");
});

it("writes nothing at all for an agent list older than the newest stored", async () => {
	await seat(CODE, {});
	await importedList({
		header: FULL,
		rows: [listed({ agentCode: CODE, dateTerminated: "2026-08-31" })],
	});
	const before = await storedDates(CODE);

	// the july roster predates the termination, so applying it would forget that the agent left
	const refused = await importAgentList(
		db,
		{
			header: header("2020-11-05", "2026-07-31"),
			rows: [listed({ agentCode: CODE })],
		},
		UM,
		AT,
	);

	expect(refused).toEqual({
		ok: false,
		reason: "stale-pull",
		pullDate: "2026-07-31",
		newest: "2026-09-18",
	});
	expect(await storedDates(CODE)).toEqual(before);
	expect(await db.select().from(carrierSnapshot)).toHaveLength(1);
});

it("lands an empty agent list as a snapshot that moves nobody", async () => {
	await seat(CODE, { appointmentDate: "2021-09-06" });

	const result = await importedList({ header: FULL, rows: [] });

	// NO RESULTS FOUND is a window typed too narrow, not a unit that lost its agents
	expect(result).toMatchObject({ updated: [], unknownAgentCodes: [] });
	expect(await storedDates(CODE)).toEqual({
		appointmentDate: "2021-09-06",
		terminationDate: null,
	});
	expect(await db.select().from(carrierSnapshot)).toHaveLength(1);
	expect(await db.select().from(snapshotAgent)).toEqual([]);
});

it("reads the codes the roster and the catalogue hold, and the newest pull per report", async () => {
	await seat(CODE, {});
	// a code with no login, as a chosen agent lands: the browser must not offer it again
	await db.insert(agent).values({ agentCode: OTHER, name: "AGENT 70100002" });
	await db.insert(plan).values([
		{ napCode: "RLP", fullName: "PRULife Your Term" },
		{
			napCode: "PLPP",
			fullName: "PRULink Protect Plus",
			retiredAt: "2026-01-31",
		},
	]);
	await importedList({ header: FULL, rows: [listed({ agentCode: CODE })] });
	const pull = { rows: [ISSUED], products: [] };
	await imported({ ...pull, header: header("2026-01-01", "2026-09-18") });
	await imported({ ...pull, header: header("2026-01-01", "2026-09-25") });

	const context = await readImportContext(db);

	expect([...context.agentCodes].sort()).toEqual([CODE, OTHER]);
	// a retired plan is claimed, not missing: naming it again would offer the um a plan she has
	expect([...context.planCodes].sort()).toEqual(["PLPP", "RLP"]);
	expect(context.newestPull).toEqual({
		AGENT_LIST: "2026-09-18",
		NAP: "2026-09-25",
	});
});

it("reads the manila day the newest file of each report was uploaded, and none for a report never imported", async () => {
	await seat(CODE, {});
	await importedList({ header: FULL, rows: [listed({ agentCode: CODE })] });
	const pull = { rows: [ISSUED], products: [] };
	await imported({ ...pull, header: header("2026-01-01", "2026-09-18") });
	await imported({ ...pull, header: header("2026-01-01", "2026-09-25") });
	// 17:00 UTC is already the next morning in manila
	await db
		.update(carrierSnapshot)
		.set({ importedAt: new Date("2026-09-19T17:00:00Z") })
		.where(eq(carrierSnapshot.reportType, "AGENT_LIST"));
	await db
		.update(carrierSnapshot)
		.set({ importedAt: new Date("2026-09-26T03:00:00Z") })
		.where(
			and(
				eq(carrierSnapshot.reportType, "NAP"),
				eq(carrierSnapshot.coverageTo, "2026-09-18"),
			),
		);
	await db
		.update(carrierSnapshot)
		.set({ importedAt: new Date("2026-09-10T01:00:00Z") })
		.where(
			and(
				eq(carrierSnapshot.reportType, "NAP"),
				eq(carrierSnapshot.coverageTo, "2026-09-25"),
			),
		);

	const context = await readImportContext(db);

	// the newest upload wins even when it covers the older window
	expect(context.lastUploaded.NAP).toBe("2026-09-26");
	expect(context.lastUploaded.AGENT_LIST).toBe("2026-09-20");
	expect(context.lastUploaded.POLICIES_ISSUED).toBeUndefined();
});

it("adds a ticked agent under the name its file spells, and adds nothing on a second save", async () => {
	const added = await addChosenAgents(db, [
		{ agentCode: OTHER, name: "SANTOS, ANA MARIE" },
	]);

	expect(added).toBe(1);
	// the name only: an agent list in the same draft sets the dates, and a draft without one has none
	expect(await db.select().from(agent)).toEqual([
		{
			agentCode: OTHER,
			name: "SANTOS, ANA MARIE",
			reportsTo: null,
			appointmentDate: null,
			terminationDate: null,
			inactiveSince: null,
			brokeAwayAt: null,
			promotedAt: null,
		},
	]);

	// save is re-runnable after a failure partway, so the second run must not clobber the first
	const again = await addChosenAgents(db, [
		{ agentCode: OTHER, name: "SANTOS, ANNA" },
	]);

	expect(again).toBe(0);
	expect((await db.select().from(agent))[0]?.name).toBe("SANTOS, ANA MARIE");
});

it("adds a ticked product as a plan, and leaves the plan she already has alone", async () => {
	const term = { contractTypeCode: "RLP", fullName: "PRULife Your Term" };

	const added = await addChosenPlans(db, [term]);

	expect(added).toBe(1);
	expect(await db.select().from(plan)).toEqual([
		{
			napCode: "RLP",
			fullName: "PRULife Your Term",
			shortName: null,
			type: null,
			currency: null,
			retiredAt: null,
		},
	]);

	// her own shorthand is on the row by the time a later draft names the code again
	await db.update(plan).set({ shortName: "Term" });
	const again = await addChosenPlans(db, [
		{ ...term, fullName: "PRULIFE YOUR TERM" },
	]);

	expect(again).toBe(0);
	expect(await db.select().from(plan)).toEqual([
		{
			napCode: "RLP",
			fullName: "PRULife Your Term",
			shortName: "Term",
			type: null,
			currency: null,
			retiredAt: null,
		},
	]);
});

const MARIA = { agentCode: CODE, name: "REYES, MARIA CLARA" };
const ANA = { agentCode: OTHER, name: "SANTOS, ANA MARIE" };

/** the second agent's transaction, so a save can leave one of the two codes unticked */
const ANAS = row({
	policyNumber: "10000080",
	transactionDate: "2026-09-05",
	agentCode: OTHER,
	agentName: ANA.name,
});

const draftNap = {
	header: header("2026-01-01", "2026-09-18"),
	rows: [ISSUED, ANAS],
	products: [],
};

it("leaves the nap import no code to name once her choices are saved", async () => {
	const saved = await saveChoices(db, { agents: [MARIA, ANA], plans: [] });

	const result = await importNap(db, draftNap, UM, AT);

	expect(saved.agentsAdded).toBe(2);
	// her choices are saved before the files are sent, so the import's list comes back empty
	expect(result).toMatchObject({ ok: true, unknownAgentCodes: [] });
});

it("names the one code she left out, and no other", async () => {
	await saveChoices(db, { agents: [MARIA], plans: [] });

	const result = await importNap(db, draftNap, UM, AT);

	// what is left in the list after a save is what she chose to leave out
	expect(result).toMatchObject({ ok: true, unknownAgentCodes: [OTHER] });
});

it("claims the products she ticked and names only the one she left out", async () => {
	const term = { contractTypeCode: "RLP", fullName: "PRULife Your Term" };
	const link = { contractTypeCode: "PLPP", fullName: "PRULink Protect Plus" };

	const saved = await saveChoices(db, { agents: [MARIA], plans: [term] });

	const result = await importNap(
		db,
		{ ...draftNap, rows: [ISSUED], products: [term, link] },
		UM,
		AT,
	);

	expect(saved.plansAdded).toBe(1);
	expect(result).toMatchObject({ ok: true, unclaimedProducts: [link] });
});

it("sets the agent list's dates on an agent row her choices have just created", async () => {
	await saveChoices(db, { agents: [ANA], plans: [] });

	const result = await importedList({
		header: FULL,
		rows: [listed({ agentCode: OTHER, dateAppointed: "2022-03-01" })],
	});

	expect(result.unknownAgentCodes).toEqual([]);
	expect(await storedDates(OTHER)).toEqual({
		appointmentDate: "2022-03-01",
		terminationDate: null,
	});
	// the name the file she ticked from spelled stays: the agent list moves the dates and nothing else
	expect((await db.select().from(agent))[0]?.name).toBe(ANA.name);
});

/**
 * the statements one worker invocation would send d1, counted where drizzle prepares them — so a
 * batch counts for each statement in it, which is the stricter of the two readings of d1's limit
 */
function countingD1(client: D1Database) {
	const counts = { statements: 0 };
	const counted = new Proxy(client, {
		get(target, key, receiver) {
			if (key === "prepare") {
				return (query: string) => {
					counts.statements += 1;
					return target.prepare(query);
				};
			}
			const value = Reflect.get(target, key, receiver);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
	return { counts, db: createDb(counted) };
}

/** the reference pull's own shape: 24 agents on the agent list, 158 rows on nap */
const ROSTER = Array.from({ length: 24 }, (_, at) =>
	listed({ agentCode: `701000${String(at).padStart(2, "0")}` }),
);

const BOOK = Array.from({ length: 158 }, (_, at) => {
	const seat = ROSTER[at % ROSTER.length];
	return row({
		policyNumber: `2734${1000 + at}`,
		transactionDate: "2026-09-04",
		agentCode: seat?.agentCode,
		agentName: seat?.agentName,
	});
});

const FIGURES = BOOK.map(({ policyNumber }) => ({
	policyNumber,
	modalPremium: 5000,
	sumAssured: 600000,
}));

it("sends no step of one whole save more statements than d1 takes in one invocation", async () => {
	const { counts, db: counted } = countingD1(d1.d1);
	const step = async (run: () => Promise<unknown>) => {
		const before = counts.statements;
		await run();
		return counts.statements - before;
	};

	const sent = [
		await step(() =>
			saveChoices(counted, {
				agents: ROSTER.map(({ agentCode, agentName }) => ({
					agentCode,
					name: agentName,
				})),
				plans: [{ contractTypeCode: "RLP", fullName: "PRULife Your Term" }],
			}),
		),
		await step(() =>
			importAgentList(counted, { header: FULL, rows: ROSTER }, UM, AT),
		),
		await step(() =>
			importNap(
				counted,
				{
					header: header("2026-01-01", "2026-09-18"),
					rows: BOOK,
					products: [],
				},
				UM,
				AT,
			),
		),
		await step(() =>
			importPoliciesIssued(counted, { header: FULL, rows: FIGURES }, UM, AT),
		),
	];

	// the free plan takes 50 in one invocation, which is why save is a sequence and not one request
	expect(Math.max(...sent)).toBeLessThanOrEqual(50);
});

it("writes one agent list's dates in fewer statements than the pull names seats", async () => {
	await db.insert(agent).values(ROSTER.map(({ agentCode }) => ({ agentCode })));
	const { counts, db: counted } = countingD1(d1.d1);

	await importAgentList(counted, { header: FULL, rows: ROSTER }, UM, AT);

	// the dates were one statement a seat, the one count in here that grew with the roster
	expect(counts.statements).toBeLessThan(ROSTER.length);
});
