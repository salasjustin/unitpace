import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ExamRoute } from "@/activity/exam-routes";
import { createDb, type Db } from "@/db/client";
import { agent, recruit, recruitItem, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	type RecruitmentFunnel,
	readRecruitmentFunnel,
} from "./recruitment-funnel.server";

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
const KATRINA = "71000002";
const APRIL = "2026-04";

beforeEach(async () => {
	await db.batch([
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: DIVINA, name: "ESPINO, DIVINA" },
		{ agentCode: KATRINA, name: "LIM, KATRINA" },
	]);
});

let seq = 0;

/** someone who signed up from divina's link, or the link `invitedBy` names */
async function signedUp(
	signedUpOn: string,
	fields: {
		verified?: boolean;
		route?: ExamRoute;
		agentCode?: string;
		invitedBy?: string;
	} = {},
) {
	seq += 1;
	const id = `recruit-${seq}`;
	await db.insert(user).values({
		id: `user-${seq}`,
		name: `Recruit Number${seq}`,
		email: `recruit${seq}@example.test`,
		emailVerified: fields.verified ?? true,
		role: "recruit",
		status: "active",
	});
	await db.insert(recruit).values({
		id,
		userId: `user-${seq}`,
		invitedBy: fields.invitedBy ?? DIVINA,
		via: "link",
		signedUpOn,
		examRoute: fields.route ?? null,
		agentCode: fields.agentCode ?? null,
	});
	return id;
}

/** progress laid down directly, every item on the one day */
async function ticked(recruitId: string, doneOn: string, itemIds: string[]) {
	for (const itemId of itemIds) {
		await db.insert(recruitItem).values({ recruitId, itemId, doneOn });
	}
}

const countOf = (funnel: RecruitmentFunnel, id: string) =>
	funnel.groups.find((group) => group.id === id)?.count;

/** someone an agent added by name, who is not on the app */
async function added(invitedBy = DIVINA) {
	seq += 1;
	const id = `recruit-${seq}`;
	await db.insert(recruit).values({
		id,
		name: `Recruit Number${seq}`,
		invitedBy,
		via: "added",
		signedUpOn: "2026-03-01",
	});
	return id;
}

/** the career preview ticked, by a session the um marked or an agent's table top */
const previewed = (
	recruitId: string,
	doneOn: string,
	via: "session" | "table-top" = "session",
) =>
	db.insert(recruitItem).values({
		recruitId,
		itemId: "career-preview-attended",
		doneOn,
		via,
	});

it("counts this month's career previews: every session, and a table top once the recruit has signed in", async () => {
	await previewed(await added(), "2026-04-01", "session");
	await previewed(
		await signedUp("2026-03-01", { verified: false }),
		"2026-04-30",
		"session",
	);
	await previewed(await signedUp("2026-03-01"), "2026-04-12", "table-top");
	await previewed(await added(), "2026-04-12", "table-top");
	await previewed(
		await signedUp("2026-03-01", { verified: false }),
		"2026-04-12",
		"table-top",
	);
	await previewed(await signedUp("2026-03-01"), "2026-03-31");
	await previewed(await signedUp("2026-04-02"), "2026-05-01");
	// signed up and signed in this month, never previewed
	await signedUp("2026-04-02");

	const funnel = await readRecruitmentFunnel(db, APRIL);

	expect(countOf(funnel, "career-preview")).toBe(3);
	expect(
		funnel.items.find((item) => item.itemId === "career-preview-attended")
			?.count,
	).toBe(3);
});

const APPLICATION = [
	"application-e-licensing-form",
	"application-valid-id",
	"application-tin",
	"application-sss",
];

it("counts a recruit under a group in the month the last item it owes was done", async () => {
	const cleared = await signedUp("2026-03-02");
	await ticked(cleared, "2026-03-20", APPLICATION.slice(0, 3));
	await ticked(cleared, "2026-04-03", APPLICATION.slice(3));
	const short = await signedUp("2026-03-02");
	await ticked(short, "2026-04-05", APPLICATION.slice(0, 3));
	const clearedBefore = await signedUp("2026-03-02");
	await ticked(clearedBefore, "2026-03-28", APPLICATION);
	const clearedAfter = await signedUp("2026-03-02");
	await ticked(clearedAfter, "2026-04-10", APPLICATION.slice(0, 3));
	await ticked(clearedAfter, "2026-05-01", APPLICATION.slice(3));

	expect(countOf(await readRecruitmentFunnel(db, APRIL), "application")).toBe(
		1,
	);
	expect(
		countOf(await readRecruitmentFunnel(db, "2026-03"), "application"),
	).toBe(1);
	expect(
		countOf(await readRecruitmentFunnel(db, "2026-05"), "application"),
	).toBe(1);
});

const EXAM = [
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
	"exam-results",
];

const IIAP_ONLY = [
	"exam-form-0930-photo-signature",
	"exam-pru-review-certificate",
	"exam-iiap-registration-file",
];

const EXAM_ON_IC = EXAM.filter((item) => !IIAP_ONLY.includes(item));

it("clears an ic-route recruit's exam without the iiap-only items", async () => {
	const onIc = await signedUp("2026-03-02", { route: "ic-online" });
	await ticked(onIc, "2026-04-20", EXAM_ON_IC);
	const noRouteYet = await signedUp("2026-03-02");
	await ticked(noRouteYet, "2026-04-20", EXAM_ON_IC);
	const onIiap = await signedUp("2026-03-02", { route: "iiap-online-trad" });
	await ticked(onIiap, "2026-04-20", EXAM_ON_IC);

	expect(countOf(await readRecruitmentFunnel(db, APRIL), "exam")).toBe(1);
});

it("counts a recruit's group only once they have signed in", async () => {
	const unverified = await signedUp("2026-03-02", { verified: false });
	await ticked(unverified, "2026-04-03", APPLICATION);

	expect(countOf(await readRecruitmentFunnel(db, APRIL), "application")).toBe(
		0,
	);
});

it("codes a recruit in the month the agent list appointed their code", async () => {
	await db.insert(agent).values([
		{
			agentCode: "72000001",
			name: "SISON, CARLA",
			appointmentDate: "2026-04-14",
		},
		{
			agentCode: "72000002",
			name: "REYES, PAOLO",
			appointmentDate: "2026-03-31",
		},
		{ agentCode: "72000003", name: "RAMOS, LIZA", appointmentDate: null },
	]);
	await signedUp("2026-01-05", { agentCode: "72000001" });
	await signedUp("2026-01-05", { agentCode: "72000002" });
	await signedUp("2026-01-05", { agentCode: "72000003" });
	// typed before the import carries it
	await signedUp("2026-01-05", { agentCode: "72000004" });

	const funnel = await readRecruitmentFunnel(db, APRIL);

	expect(countOf(funnel, "coding")).toBe(1);
	expect(countOf(await readRecruitmentFunnel(db, "2026-03"), "coding")).toBe(1);
});

it("gives each group its share of the group before, and none off a group that counted nothing", async () => {
	for (const day of ["2026-04-01", "2026-04-02", "2026-04-03", "2026-04-04"]) {
		await previewed(await signedUp(day), day);
	}
	const cleared = await signedUp("2026-03-02");
	await ticked(cleared, "2026-04-03", APPLICATION);

	const funnel = await readRecruitmentFunnel(db, APRIL);

	expect(
		funnel.groups.map(({ id, count, ofBefore }) => [id, count, ofBefore]),
	).toEqual([
		["career-preview", 4, null],
		["application", 1, 25],
		["exam", 0, 0],
		["mtm-debriefing", 0, null],
		["btc", 0, null],
		["licensing", 0, null],
		["rop-1", 0, null],
		["coding", 0, null],
	]);
});

it("names the eight groups in the funnel's order and no recruit anywhere", async () => {
	const carla = await signedUp("2026-04-02");
	await ticked(carla, "2026-04-03", APPLICATION);

	const funnel = await readRecruitmentFunnel(db, APRIL);

	expect(funnel.groups.map((group) => group.name)).toEqual([
		"Career preview",
		"Application",
		"Exam",
		"MTM debriefing",
		"BTC",
		"Licensing",
		"ROP 1",
		"Coding",
	]);
	expect(countOf(funnel, "application")).toBe(1);
	const sent = JSON.stringify(funnel);
	for (const trace of [
		carla,
		`user-${seq}`,
		`Number${seq}`,
		`recruit${seq}@`,
	]) {
		expect(sent).not.toContain(trace);
	}
});

describe("the analytics tab's lines, each read off the items inside its group", () => {
	/** the recruits with the item done in the month */
	const doneIn = (funnel: RecruitmentFunnel, itemId: string) =>
		funnel.items.find((item) => item.itemId === itemId)?.count;

	let funnel: RecruitmentFunnel;

	beforeEach(async () => {
		const first = await signedUp("2026-03-02");
		await ticked(first, "2026-04-06", [
			"application-e-licensing-form",
			"application-tin",
			"application-sss",
			"exam-fee",
			"exam-registered",
			"mtm-debriefing-paid",
			"mtm-debriefing-attended",
			"rop-1-ilt-1",
		]);
		const second = await signedUp("2026-03-02");
		await ticked(second, "2026-04-09", [
			"application-e-licensing-form",
			"application-tin",
			"exam-fee",
			"mtm-debriefing-paid",
		]);
		// the sss that pairs with april's tin went in during march, so the pair is april's
		await ticked(second, "2026-03-25", ["application-sss"]);
		const third = await signedUp("2026-03-02");
		await ticked(third, "2026-04-11", ["application-tin", "exam-fee"]);
		// march's figures are march's
		await ticked(third, "2026-03-11", [
			"application-e-licensing-form",
			"exam-registered",
			"mtm-debriefing-attended",
			"rop-1-ilt-1",
		]);
		const unverified = await signedUp("2026-03-02", { verified: false });
		await ticked(unverified, "2026-04-06", ["exam-fee", "rop-1-ilt-1"]);

		funnel = await readRecruitmentFunnel(db, APRIL);
	});

	it("reads e-licensing applicants off the e-licensing detail form", () => {
		expect(doneIn(funnel, "application-e-licensing-form")).toBe(2);
	});

	it("reads tin & sss as the recruits who handed in both, the later of the two this month", () => {
		expect(funnel.tinAndSss).toBe(2);
	});

	it("reads paid examinees off the exam fee", () => {
		expect(doneIn(funnel, "exam-fee")).toBe(3);
	});

	it("reads registered examinees off registered for the exam", () => {
		expect(doneIn(funnel, "exam-registered")).toBe(1);
	});

	it("reads paid mtm off the mtm group's paid", () => {
		expect(doneIn(funnel, "mtm-debriefing-paid")).toBe(2);
	});

	it("reads attended mtm off the mtm group's attended", () => {
		expect(doneIn(funnel, "mtm-debriefing-attended")).toBe(1);
	});

	it("reads rop 1 registrants off ilt 1", () => {
		expect(doneIn(funnel, "rop-1-ilt-1")).toBe(1);
	});
});

it("narrowed to an inviter, counts only the recruits from their link at every group", async () => {
	await db.insert(agent).values({
		agentCode: "72000001",
		name: "SISON, CARLA",
		appointmentDate: "2026-04-14",
	});
	await db.insert(agent).values({
		agentCode: "72000002",
		name: "REYES, PAOLO",
		appointmentDate: "2026-04-15",
	});
	const divinas = await signedUp("2026-04-02", { agentCode: "72000001" });
	await previewed(divinas, "2026-04-02");
	await ticked(divinas, "2026-04-03", APPLICATION);
	const katrinas = await signedUp("2026-04-02", {
		invitedBy: KATRINA,
		agentCode: "72000002",
	});
	await previewed(katrinas, "2026-04-02");
	await ticked(katrinas, "2026-04-03", APPLICATION);
	await previewed(await added(KATRINA), "2026-04-05");

	const divina = await readRecruitmentFunnel(db, APRIL, DIVINA);
	const katrina = await readRecruitmentFunnel(db, APRIL, KATRINA);
	const unit = await readRecruitmentFunnel(db, APRIL);

	for (const id of ["career-preview", "application", "coding"]) {
		expect(countOf(divina, id)).toBe(1);
	}
	expect(countOf(katrina, "career-preview")).toBe(2);
	expect(countOf(katrina, "application")).toBe(1);
	expect(countOf(katrina, "coding")).toBe(1);
	expect(countOf(unit, "career-preview")).toBe(3);
	expect(countOf(unit, "coding")).toBe(2);
	expect(
		divina.items.find((item) => item.itemId === "application-tin")?.count,
	).toBe(1);
});
