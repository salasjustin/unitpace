import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
	type ActivityDraft,
	activityWriteFor,
	writeActivities,
} from "@/activity/activity.server";
import { recordUnitEvent } from "@/activity/unit-event.server";
import { createDb, type Db } from "@/db/client";
import {
	activity,
	activityVariantChoice,
	agent,
	type ClientWarmth,
	carrierSnapshot,
	challenge,
	challengeMember,
	challengeRow,
	client,
	napRow,
	plan,
	recruit,
	recruitItem,
	type SeatRole,
	snapshotAgent,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	readRecruitmentPage,
	readRecruitmentTab,
	readSalesPage,
	readSalesTab,
	readUnitEventsPage,
	readUnitEventsTab,
} from "./activities.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

/** the manila day every reading below is taken on; the month is sixteen days old */
const TODAY = "2026-09-16";

const MONTH_TO_DATE = { scope: "month", date: TODAY } as const;
const YEAR_TO_DATE = { scope: "year", date: TODAY } as const;

const ALEX = "70180023";
const MIA = "70106992";
const ENRICO = "70106993";

// carrier rows point at snapshots, snapshots at the seat that imported them: children go first
beforeEach(async () => {
	await db.batch([
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(challengeMember),
		db.delete(challengeRow),
		db.delete(challenge),
		db.delete(activityVariantChoice),
		db.delete(activity),
		db.delete(client),
		db.delete(napRow),
		db.delete(snapshotAgent),
		db.delete(carrierSnapshot),
		db.delete(plan),
		db.delete(user),
		db.delete(agent),
	]);
});

let seq = 0;

interface SeatSeed {
	name: string;
	agentCode: string;
	role?: SeatRole;
	terminationDate?: string | null;
}

/** one seat carrying an agent code: the agent row the roster joins through, and the user row */
async function seedSeat(seat: SeatSeed): Promise<string> {
	seq += 1;
	await db.insert(agent).values({
		agentCode: seat.agentCode,
		name: seat.name,
		appointmentDate: "2024-01-01",
		terminationDate: seat.terminationDate ?? null,
	});
	await db.insert(user).values({
		id: `seat-${seq}`,
		name: seat.name,
		email: `seat${seq}@example.test`,
		role: seat.role ?? "agent",
		status: "active",
		agentCode: seat.agentCode,
	});
	return `seat-${seq}`;
}

let pulls = 0;

/** one stored nap pull over the window it covered */
async function seedPull(from: string, to: string): Promise<string> {
	const id = `snap-${++pulls}`;
	const um = await seedSeat({
		name: "SANDOVAL, ALEX",
		agentCode: ALEX,
		role: "um",
	});
	await db.insert(carrierSnapshot).values({
		id,
		reportType: "NAP",
		pullerCode: ALEX,
		pullerName: "SANDOVAL, ALEX",
		branch: "00999 - SAMPLE BRANCH INC.",
		coverageFrom: from,
		coverageTo: to,
		importedBy: um,
	});
	return id;
}

let policies = 0;

const seedSale = (
	snapshotId: string,
	sale: { date: string; api: number; ccCredit: number; agentCode?: string },
) =>
	db.insert(napRow).values({
		policyNumber: String(10000001 + policies++),
		transactionDate: sale.date,
		accountType: "IS",
		contractTypeCode: "RLP",
		agentCode: sale.agentCode ?? ALEX,
		agentName: "SANDOVAL, ALEX",
		api: sale.api,
		ccCredit: sale.ccCredit,
		snapshotId,
	});

const seedActivity = (draft: ActivityDraft) =>
	writeActivities(db, [activityWriteFor(draft)]);

const seedApproach = (agentCode: string, date: string) =>
	seedActivity({
		agentCode,
		date,
		recordedBy: "agent",
		what: { funnelStep: "approached" },
	});

let clients = 0;

/** a client of one agent, held as an alias, with the steps they reached logged against them */
async function seedClient(details: {
	agentCode: string;
	alias: string;
	referrerAlias?: string;
	warmth?: ClientWarmth;
	occupationId?: string;
	steps?: Array<"presented" | "closed" | "submitted">;
	date?: string;
}): Promise<string> {
	const id = `client-${++clients}`;
	await db.insert(client).values({
		id,
		agentCode: details.agentCode,
		alias: details.alias,
		referrerAlias: details.referrerAlias ?? null,
		warmth: details.warmth ?? null,
		occupationId: details.occupationId ?? null,
	});
	for (const step of details.steps ?? [])
		await seedActivity({
			agentCode: details.agentCode,
			date: details.date ?? "2026-09-12",
			recordedBy: "client_move",
			what: { funnelStep: step, clientId: id },
		});
	return id;
}

const counts = (funnel: Awaited<ReturnType<typeof readSalesTab>>["funnel"]) =>
	funnel.map((step) => step.count);

it("reads an empty unit as five zeroed steps", async () => {
	const home = await readSalesTab(db, MONTH_TO_DATE);

	expect(home.funnel.map((step) => step.step)).toEqual([
		"approached",
		"presented",
		"closed",
		"submitted",
		"issued",
	]);
	expect(counts(home.funnel)).toEqual([0, 0, 0, 0, 0]);
});

it("draws the funnel from the activity record", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedApproach(MIA, "2026-08-20");
	await seedApproach(MIA, "2026-09-11");
	await seedApproach(ENRICO, "2026-09-11");
	await seedClient({
		agentCode: MIA,
		alias: "Doc from the gym",
		steps: ["presented", "closed", "submitted"],
	});
	await seedClient({
		agentCode: ENRICO,
		alias: "Teacher Ana",
		steps: ["presented"],
	});

	const home = await readSalesTab(db, YEAR_TO_DATE);

	expect(counts(home.funnel)).toEqual([3, 2, 1, 1, 0]);
	expect(home.funnel[1]?.conversionPercent).toBeCloseTo(66.67, 2);
	expect(home.activity.unit).toEqual({
		approached: 3,
		presented: 2,
		closed: 1,
		submitted: 1,
	});
	// year to date: last month's approach is inside it
	expect(home.activity.span).toEqual({ start: "2026-01-01", end: TODAY });
});

it("counts issued from the import over the funnel's own span", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-09-10");
	const snapshot = await seedPull("2026-08-01", "2026-09-15");
	await seedSale(snapshot, { date: "2026-09-12", api: 100_000, ccCredit: 1 });
	await seedSale(snapshot, { date: "2026-09-14", api: 76_000, ccCredit: 1 });
	// issued last month: outside the month to date the cards are read over
	await seedSale(snapshot, { date: "2026-08-28", api: 500_000, ccCredit: 4 });

	const home = await readSalesTab(db, MONTH_TO_DATE);

	expect(home.funnel[4]).toEqual({
		step: "issued",
		count: 2,
		conversionPercent: null,
	});
});

it("keeps a closed seat's figures and offers the seat to no present-day list", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({
		name: "BACANI, ENRICO",
		agentCode: ENRICO,
		terminationDate: "2026-09-08",
	});
	await seedApproach(ENRICO, "2026-09-04");

	const sales = await readSalesTab(db, MONTH_TO_DATE);
	const unitEvents = await readUnitEventsTab(db, TODAY);

	expect(
		sales.activity.rows.map((row) => [row.agentCode, row.counts.approached]),
	).toEqual([
		[ENRICO, 1],
		[ALEX, 0],
	]);
	expect(unitEvents.attendees.map((one) => one.agentCode)).toEqual([ALEX]);
});

it("hands the um counts, rates and occupations, and never a client's alias", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedClient({
		agentCode: MIA,
		alias: "Doc from the gym",
		referrerAlias: "Kuya Ben",
		warmth: "warm",
		occupationId: "doctor",
		steps: ["presented", "closed"],
	});
	await seedClient({
		agentCode: MIA,
		alias: "Teacher Ana",
		warmth: "cold",
		occupationId: "teacher",
		steps: ["presented"],
	});

	const home = await readSalesTab(db, MONTH_TO_DATE);

	expect(home.clients.warmth).toEqual([
		{ warmth: "warm", clients: 1, closed: 1, closeRate: 100 },
		{ warmth: "cold", clients: 1, closed: 0, closeRate: 0 },
	]);
	expect(home.clients.occupations).toEqual([
		{ occupation: "doctor", clients: 1, closed: 1 },
		{ occupation: "teacher", clients: 1, closed: 0 },
	]);
	// the whole read, not the two cards: no alias reaches the um by any path on this screen
	const read = JSON.stringify(home);
	expect(read).not.toContain("Doc from the gym");
	expect(read).not.toContain("Teacher Ana");
	expect(read).not.toContain("Kuya Ben");
	expect(read).not.toContain("client-");
});

it("hands the unit events section the tick list's own reads, so the sheet opens on the same load", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: TODAY,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: [{ agentCode: MIA }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	const home = await readUnitEventsTab(db, TODAY);

	expect(
		home.unitActivities.map((group) => group.activities.map((one) => one.id)),
	).toEqual([["attend", "unit-gc"]]);
	// the um is on the tick list too: they were in the room or they were not
	expect(home.attendees).toEqual([
		{ agentCode: ALEX, name: "SANDOVAL, ALEX" },
		{ agentCode: MIA, name: "TAN, MIA" },
	]);
	expect(home.unitEvents).toEqual([
		{
			date: TODAY,
			activityTypeId: "attend",
			activityName: "Attend",
			variantNames: ["KASH session"],
			roomVariantIds: ["attend-kash-session"],
			ticks: [
				{
					activityId: logged.activities[0]?.id,
					agentCode: MIA,
					name: "TAN, MIA",
					variantIds: ["attend-kash-session"],
				},
			],
		},
	]);
});

/** one unit event on `date`, the room ticked as `attendees` */
async function seedUnitEvent(date: string, attendees: string[]) {
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date,
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: attendees.map((agentCode) => ({ agentCode })),
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);
}

it("narrowed to an agent, keeps only the events they were ticked in, each with its whole room", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedUnitEvent("2026-09-10", [MIA, ENRICO]);
	await seedUnitEvent("2026-09-12", [ENRICO]);

	const tab = await readUnitEventsTab(db, TODAY, MIA);

	expect(
		tab.unitEvents.map((group) => [
			group.date,
			group.ticks.map((tick) => tick.agentCode),
		]),
	).toEqual([["2026-09-10", [ENRICO, MIA]]]);
	// the sheet still logs for the whole room
	expect(tab.attendees.map((one) => one.agentCode)).toEqual([
		ENRICO,
		ALEX,
		MIA,
	]);
});

it("reads every unit event, the filter cleared, for a code the unit never carried", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedUnitEvent("2026-09-10", [MIA]);
	await seedUnitEvent("2026-09-12", [ALEX]);

	const page = await readUnitEventsPage(db, TODAY, { agent: "99999999" });

	expect(page.agent).toBeNull();
	expect(page.choices.map((one) => one.agentCode)).toEqual([ALEX, MIA]);
	expect(page.unitEvents.map((group) => group.date)).toEqual([
		"2026-09-12",
		"2026-09-10",
	]);
});

it("reads the named agent's unit events on the page, the filter naming them", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedUnitEvent("2026-09-10", [MIA]);
	await seedUnitEvent("2026-09-12", [ALEX]);

	const page = await readUnitEventsPage(db, TODAY, { agent: MIA });

	expect(page.agent).toBe(MIA);
	expect(page.unitEvents.map((group) => group.date)).toEqual(["2026-09-10"]);
});

it("reads the month to date: last month's activity, clients and issued are no part of it", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-08-31");
	await seedApproach(MIA, "2026-09-01");
	await seedClient({
		agentCode: MIA,
		alias: "Teacher Ana",
		warmth: "warm",
		steps: ["presented"],
		date: "2026-08-31",
	});
	const snapshot = await seedPull("2026-08-01", "2026-09-15");
	await seedSale(snapshot, { date: "2026-08-31", api: 90_000, ccCredit: 1 });
	await seedSale(snapshot, { date: "2026-09-01", api: 76_000, ccCredit: 2 });

	const home = await readSalesTab(db, MONTH_TO_DATE);

	expect(home.activity.span).toEqual({ start: "2026-09-01", end: TODAY });
	expect(counts(home.funnel)).toEqual([1, 0, 0, 0, 2]);
	expect(
		home.activity.rows.map((row) => [row.agentCode, row.rankValue]),
	).toEqual([
		[MIA, 1],
		[ALEX, 0],
	]);
	expect(home.clients.warmth[0]?.clients).toBe(0);
});

it("reads a custom span, both ends inside and nothing past its last day", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-09-09");
	await seedApproach(MIA, "2026-09-10");
	await seedApproach(MIA, "2026-09-12");
	await seedApproach(MIA, "2026-09-13");
	await seedClient({
		agentCode: MIA,
		alias: "Doc from the gym",
		warmth: "cold",
		steps: ["presented", "closed"],
		date: "2026-09-12",
	});
	await seedClient({
		agentCode: MIA,
		alias: "Teacher Ana",
		warmth: "cold",
		steps: ["presented"],
		date: "2026-09-14",
	});
	const snapshot = await seedPull("2026-08-01", "2026-09-15");
	await seedSale(snapshot, { date: "2026-09-12", api: 76_000, ccCredit: 1 });
	await seedSale(snapshot, { date: "2026-09-13", api: 90_000, ccCredit: 2 });

	const home = await readSalesTab(db, {
		scope: "custom",
		date: TODAY,
		from: "2026-09-10",
		to: "2026-09-12",
	});

	expect(home.activity.span).toEqual({
		start: "2026-09-10",
		end: "2026-09-12",
	});
	expect(counts(home.funnel)).toEqual([2, 1, 1, 0, 1]);
	expect(
		home.activity.rows.find((row) => row.agentCode === MIA)?.rankValue,
	).toBe(4);
	expect(home.clients.warmth[1]).toMatchObject({ clients: 1, closed: 1 });
});

it("offers a custom range from the first counted activity or imported day, through today", async () => {
	expect((await readSalesTab(db, MONTH_TO_DATE)).bounds).toBeNull();

	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-06-03");
	const activityOnly = await readSalesTab(db, MONTH_TO_DATE);
	const pull = await seedPull("2026-05-01", "2026-08-31");
	// a pull reaching nobody says nothing about its window, as on production
	await db.insert(snapshotAgent).values({ snapshotId: pull, agentCode: MIA });
	const withImport = await readSalesTab(db, MONTH_TO_DATE);

	expect(activityOnly.bounds).toEqual({
		earliest: "2026-06-03",
		latest: TODAY,
	});
	expect(withImport.bounds).toEqual({ earliest: "2026-05-01", latest: TODAY });
});

it("dates no range off a row the unit recorded", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedApproach(MIA, "2026-09-10");
	const logged = await recordUnitEvent(
		db,
		{
			actor: "um",
			date: "2026-09-01",
			activityTypeId: "attend",
			attendees: [{ agentCode: MIA }, { agentCode: ALEX }],
		},
		TODAY,
	);
	if (!logged.ok) throw new Error(`the event was refused: ${logged.reason}`);

	const home = await readSalesTab(db, MONTH_TO_DATE);

	expect(home.bounds).toEqual({ earliest: "2026-09-10", latest: TODAY });
});

it("narrowed to an agent, counts only the cases issued on their code", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	const snapshot = await seedPull("2026-08-01", "2026-09-15");
	await seedSale(snapshot, {
		date: "2026-09-12",
		api: 100_000,
		ccCredit: 1,
		agentCode: MIA,
	});
	await seedSale(snapshot, { date: "2026-09-14", api: 76_000, ccCredit: 1 });

	const page = await readSalesPage(db, { ...MONTH_TO_DATE, agent: MIA });

	expect(page.funnel[4]?.count).toBe(1);
});

it("narrows the sales page's funnel and client mix to an agent, the table staying the unit's with their row marked", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedApproach(MIA, "2026-09-10");
	await seedApproach(ENRICO, "2026-09-10");
	await seedApproach(ENRICO, "2026-09-11");
	await seedClient({
		agentCode: MIA,
		alias: "Doc from the gym",
		warmth: "warm",
		occupationId: "doctor",
		steps: ["presented", "closed"],
	});
	await seedClient({
		agentCode: ENRICO,
		alias: "Teacher Ana",
		warmth: "cold",
		occupationId: "teacher",
		steps: ["presented"],
	});

	const page = await readSalesPage(db, { ...MONTH_TO_DATE, agent: MIA });

	expect(page.agent).toBe(MIA);
	expect(counts(page.funnel)).toEqual([1, 1, 1, 0, 0]);
	expect(page.clients.occupations).toEqual([
		{ occupation: "doctor", clients: 1, closed: 1 },
	]);
	expect(page.clients.warmth[1]?.clients).toBe(0);
	expect(page.activity.rows.map((row) => row.agentCode)).toEqual([
		ENRICO,
		MIA,
		ALEX,
	]);
	expect(page.activity.unit.approached).toBe(3);
	expect(page.choices.map((choice) => choice.agentCode)).toEqual([
		ENRICO,
		ALEX,
		MIA,
	]);
	expect(JSON.stringify(page.clients)).not.toMatch(/Doc from the gym/);
});

it("reads the whole unit's sales page for a code the unit never carried", async () => {
	await seedSeat({ name: "TAN, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedApproach(MIA, "2026-09-10");
	await seedApproach(ENRICO, "2026-09-11");
	const snapshot = await seedPull("2026-08-01", "2026-09-15");
	await seedSale(snapshot, { date: "2026-09-12", api: 100_000, ccCredit: 1 });

	const page = await readSalesPage(db, {
		...MONTH_TO_DATE,
		agent: "99999999",
	});

	expect(page.agent).toBeNull();
	expect(counts(page.funnel)).toEqual([2, 0, 0, 0, 1]);
});

/** a signed-in recruit off mia's link, or the link `invitedBy` names, previewed the day they signed up */
async function seedSignUp(signedUpOn: string, invitedBy = MIA) {
	const id = `recruit-${++seq}`;
	await db.insert(user).values({
		id: `user-${id}`,
		name: `Recruit ${seq}`,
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
		signedUpOn,
	});
	await db.insert(recruitItem).values({
		recruitId: id,
		itemId: "career-preview-attended",
		doneOn: signedUpOn,
		via: "session",
	});
}

it("reads the recruitment funnel over the current manila month, or the month the um picks", async () => {
	await seedSeat({ name: "REYES, MIA", agentCode: MIA });
	await seedSignUp("2026-09-02");
	await seedSignUp("2026-08-20");
	await seedSignUp("2026-08-21");

	const thisMonth = (await readRecruitmentTab(db, TODAY)).recruitment;
	const august = (await readRecruitmentTab(db, TODAY, "2026-08")).recruitment;

	expect(thisMonth.month).toBe("2026-09");
	expect(thisMonth.groups[0]).toMatchObject({ id: "career-preview", count: 1 });
	expect(august.month).toBe("2026-08");
	expect(august.groups[0]).toMatchObject({ id: "career-preview", count: 2 });
});

it("narrows the recruitment page to the recruits an agent invited, the funnel and the list alike", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "REYES, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSignUp("2026-09-02");
	await seedSignUp("2026-09-03", ENRICO);
	await seedSignUp("2026-09-04", ENRICO);

	const page = await readRecruitmentPage(db, TODAY, { agent: MIA });

	expect(page.agent).toBe(MIA);
	expect(page.recruitment.groups[0]).toMatchObject({
		id: "career-preview",
		count: 1,
	});
	expect(page.recruits.map((one) => one.invitedBy.agentCode)).toEqual([MIA]);
	expect(page.choices.map((choice) => choice.name)).toEqual([
		"BACANI, ENRICO",
		"REYES, MIA",
		"SANDOVAL, ALEX",
	]);
});

it("reads the whole unit's recruitment page for a code the unit never carried", async () => {
	await seedSeat({ name: "SANDOVAL, ALEX", agentCode: ALEX, role: "um" });
	await seedSeat({ name: "REYES, MIA", agentCode: MIA });
	await seedSeat({ name: "BACANI, ENRICO", agentCode: ENRICO });
	await seedSignUp("2026-09-02");
	await seedSignUp("2026-09-03", ENRICO);

	const page = await readRecruitmentPage(db, TODAY, {
		recruitMonth: "2026-09",
		agent: "99999999",
	});

	expect(page.agent).toBeNull();
	expect(page.recruitment.month).toBe("2026-09");
	expect(page.recruitment.groups[0]).toMatchObject({ count: 2 });
	expect(page.recruits).toHaveLength(2);
});

it("reads each tab's own fields and nothing another tab draws", async () => {
	const [sales, recruitment, unitEvents] = await Promise.all([
		readSalesTab(db, MONTH_TO_DATE),
		readRecruitmentTab(db, TODAY),
		readUnitEventsTab(db, TODAY),
	]);

	expect(Object.keys(sales).sort()).toEqual([
		"activity",
		"bounds",
		"clients",
		"funnel",
	]);
	expect(Object.keys(recruitment).sort()).toEqual(["date", "recruitment"]);
	expect(Object.keys(unitEvents).sort()).toEqual([
		"attendees",
		"date",
		"unitActivities",
		"unitEvents",
	]);
});
