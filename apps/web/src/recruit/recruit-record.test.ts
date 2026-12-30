import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convertRecruitToAgent } from "@/auth/recruit-conversion.server";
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
import {
	readRecruit,
	readRecruits,
	setRecruitAgentCode,
	setRecruitExamRoute,
	tickRecruitItem,
	untickRecruitItem,
} from "./recruit-record.server";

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
		{ agentCode: KATRINA, name: "PERALTA, KATRINA" },
	]);
	// divina holds a seat, so her sign-in name is the one the unit knows her by; katrina holds none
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

/** someone who signed up from an agent's link; `at` orders two sign-ups on one manila day */
async function signedUp(
	name: string,
	invitedBy: string,
	signedUpOn: string,
	fields: { at?: number; verified?: boolean; via?: "link" | "qr" } = {},
) {
	const id = `recruit-${name}`;
	await db.insert(user).values({
		id: `user-${name}`,
		name,
		email: `${name.toLowerCase().replace(/ /g, ".")}@example.test`,
		emailVerified: fields.verified ?? true,
		role: "recruit",
		status: "active",
		createdAt: new Date(fields.at ?? Date.parse(signedUpOn)),
	});
	await db.insert(recruit).values({
		id,
		userId: `user-${name}`,
		invitedBy,
		via: fields.via ?? "link",
		facebook: `fb.com/${name}`,
		signedUpOn,
	});
	return id;
}

/** someone not on the app, entered by name */
async function addedByHand(
	name: string,
	invitedBy: string,
	signedUpOn: string,
) {
	const id = `recruit-${name}`;
	await db.insert(recruit).values({
		id,
		name,
		invitedBy,
		via: "added",
		signedUpOn,
	});
	return id;
}

/** the seeded items a tick records: all but the coding pair, which read the recruit instead */
const everyTickable = [
	"career-preview-attended",
	"application-e-licensing-form",
	"application-valid-id",
	"application-tin",
	"application-sss",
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
	"mtm-debriefing-paid",
	"mtm-debriefing-attended",
	"btc-paid",
	"licensing-paid",
	"rop-1-ilt-1",
	"rop-1-ilt-2",
];

const IIAP_ONLY = [
	"exam-form-0930-photo-signature",
	"exam-pru-review-certificate",
	"exam-iiap-registration-file",
];

/** progress laid down directly, so a read's test does not lean on the writes */
async function ticked(recruitId: string, itemIds: string[]) {
	for (const itemId of itemIds) {
		await db
			.insert(recruitItem)
			.values({ recruitId, itemId, doneOn: "2026-04-02" });
	}
}

describe("readRecruits", () => {
	it("lists every recruit newest sign-up first, with who invited them and how", async () => {
		await signedUp("Carla Sison", DIVINA, "2026-03-02");
		await signedUp("Paolo Reyes", KATRINA, "2026-04-08", { via: "qr" });
		await signedUp("Liza Ramos", DIVINA, "2026-04-08", {
			at: Date.parse("2026-04-08T01:00:00Z"),
		});

		const list = await readRecruits(db);

		expect(list.map((one) => one.name)).toEqual([
			"Liza Ramos",
			"Paolo Reyes",
			"Carla Sison",
		]);
		expect(list[1]).toEqual({
			id: "recruit-Paolo Reyes",
			name: "Paolo Reyes",
			email: "paolo.reyes@example.test",
			onApp: true,
			signedIn: true,
			invitedBy: { agentCode: KATRINA, name: "PERALTA, KATRINA" },
			via: "qr",
			signedUpOn: "2026-04-08",
			examRoute: null,
			agentCode: null,
			currentGroup: "career-preview",
			nextItem: {
				id: "career-preview-attended",
				name: "Career preview",
			},
			codedOn: null,
			done: 0,
			total: 25,
		});
		expect(list[2]?.invitedBy).toEqual({
			agentCode: DIVINA,
			name: "Divina Grace Espino",
		});
	});

	it("lists a recruit who never signed in, marked so", async () => {
		await signedUp("Jun Dela Pena", DIVINA, "2026-09-16", { verified: false });

		const [jun] = await readRecruits(db);

		expect(jun).toMatchObject({ name: "Jun Dela Pena", signedIn: false });
	});

	it("lists a recruit added by hand under the name typed, off the app, with no email", async () => {
		await addedByHand("Rosa Lim", DIVINA, "2026-09-20");
		await ticked("recruit-Rosa Lim", ["career-preview-attended"]);

		const [rosa] = await readRecruits(db);

		expect(rosa).toMatchObject({
			id: "recruit-Rosa Lim",
			name: "Rosa Lim",
			email: null,
			onApp: false,
			signedIn: false,
			via: "added",
			invitedBy: { agentCode: DIVINA, name: "Divina Grace Espino" },
			done: 1,
		});
	});

	it("moves the current group on as its items are done, and names the next one", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await ticked(jun, [
			"career-preview-attended",
			"application-e-licensing-form",
		]);

		const [inApplication] = await readRecruits(db);
		await ticked(jun, [
			"application-valid-id",
			"application-tin",
			"application-sss",
		]);
		const [inExam] = await readRecruits(db);

		expect(inApplication).toMatchObject({
			currentGroup: "application",
			nextItem: { id: "application-valid-id", name: "Proof of valid ID" },
			done: 2,
		});
		expect(inExam).toMatchObject({
			currentGroup: "exam",
			nextItem: { id: "exam-registration-form", name: "Registration form" },
			done: 5,
		});
	});

	it("reads the group as the first holding an item still to do, whatever is done past it", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await ticked(jun, ["application-e-licensing-form", "btc-paid"]);

		const [row] = await readRecruits(db);

		expect(row).toMatchObject({ currentGroup: "career-preview", done: 2 });
	});

	it("reads all 25 done as done: the last 23 ticked, the code typed and the agent list's date", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await ticked(mark, everyTickable);
		await db
			.insert(agent)
			.values({ agentCode: "71009999", appointmentDate: "2026-04-01" });
		await db
			.update(recruit)
			.set({ agentCode: "71009999" })
			.where(eq(recruit.id, mark));

		const [row] = await readRecruits(db);

		expect(row).toMatchObject({
			currentGroup: "done",
			nextItem: null,
			codedOn: "2026-04-01",
			agentCode: "71009999",
			done: 25,
			total: 25,
		});
	});

	it("holds a typed code short of coded until the agent list carries its date", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await ticked(mark, everyTickable);
		await db
			.update(recruit)
			.set({ agentCode: "71009999" })
			.where(eq(recruit.id, mark));

		const [row] = await readRecruits(db);

		expect(row).toMatchObject({
			currentGroup: "coding",
			nextItem: { id: "coding-date-coded", name: "Date coded" },
			codedOn: null,
			done: 24,
		});
	});

	it("owes an ic recruit none of the three iiap-only items, so exam closes without them", async () => {
		const ana = await signedUp("Ana Cruz", DIVINA, "2026-02-28");
		await db
			.update(recruit)
			.set({ examRoute: "ic-online" })
			.where(eq(recruit.id, ana));
		await ticked(
			ana,
			everyTickable.filter(
				(id) => !IIAP_ONLY.includes(id) && !id.startsWith("mtm"),
			),
		);

		const [row] = await readRecruits(db);

		expect(row).toMatchObject({
			currentGroup: "mtm-debriefing",
			nextItem: { id: "mtm-debriefing-paid", name: "Paid" },
			total: 22,
		});
	});
});

describe("readRecruit", () => {
	it("gives the recruit's identity, route and code, and every group and item with its progress", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await db
			.update(recruit)
			.set({ examRoute: "iiap-online-trad" })
			.where(eq(recruit.id, jun));
		await ticked(jun, ["career-preview-attended"]);
		await db.insert(recruitItem).values({
			recruitId: jun,
			itemId: "exam-fee",
			doneOn: "2026-04-11",
			receiptNumber: "0041187",
		});

		const page = await readRecruit(db, jun, TODAY);

		expect(page).toMatchObject({
			id: jun,
			name: "Jun Dela Pena",
			email: "jun.dela.pena@example.test",
			signedIn: true,
			facebook: "fb.com/Jun Dela Pena",
			invitedBy: { agentCode: DIVINA, name: "Divina Grace Espino" },
			via: "link",
			signedUpOn: "2026-03-28",
			examRoute: "iiap-online-trad",
			agentCode: null,
			codedOn: null,
			currentGroup: "application",
			done: 2,
			total: 25,
		});
		expect(page?.groups.map((group) => group.id)).toEqual([
			"career-preview",
			"application",
			"exam",
			"mtm-debriefing",
			"btc",
			"licensing",
			"rop-1",
			"coding",
		]);
		const items = page?.groups.flatMap((group) => group.items) ?? [];
		expect(items).toHaveLength(25);
		expect(
			items.find((item) => item.id === "career-preview-attended"),
		).toMatchObject({
			kind: "dated",
			done: true,
			progress: { doneOn: "2026-04-02", receiptNumber: null },
		});
		expect(items.find((item) => item.id === "exam-fee")).toMatchObject({
			kind: "payment",
			done: true,
			progress: { doneOn: "2026-04-11", receiptNumber: "0041187" },
		});
		expect(items.find((item) => item.id === "exam-results")).toMatchObject({
			done: false,
			progress: null,
		});
	});

	it("reads date coded from the agent list through the recruit's code, and agent code as typed", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await db
			.insert(agent)
			.values({ agentCode: "71009999", appointmentDate: "2026-04-01" });
		await db
			.update(recruit)
			.set({ agentCode: "71009999" })
			.where(eq(recruit.id, mark));

		const coding = (await readRecruit(db, mark, TODAY))?.groups.find(
			(group) => group.id === "coding",
		);

		expect(coding?.items).toMatchObject([
			{
				id: "coding-date-coded",
				done: true,
				progress: { doneOn: "2026-04-01", receiptNumber: null },
			},
			{ id: "coding-agent-code", done: true, progress: null },
		]);
	});

	it("leaves date coded undone while the agent list has no date for the code", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await db
			.update(recruit)
			.set({ agentCode: "71009999" })
			.where(eq(recruit.id, mark));

		const coding = (await readRecruit(db, mark, TODAY))?.groups.find(
			(group) => group.id === "coding",
		);

		expect(coding?.items[0]).toMatchObject({ done: false, progress: null });
	});

	it("reads a date the agent list moves for the code on the next read, with no write to the recruit", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await db
			.insert(agent)
			.values({ agentCode: "71009999", appointmentDate: "2026-04-01" });
		await db
			.update(recruit)
			.set({ agentCode: "71009999" })
			.where(eq(recruit.id, mark));
		const codedOn = async () =>
			(await progressOn(mark, "coding-date-coded"))?.doneOn;
		expect(await codedOn()).toBe("2026-04-01");

		await db
			.update(agent)
			.set({ appointmentDate: "2026-04-06" })
			.where(eq(agent.agentCode, "71009999"));

		expect(await codedOn()).toBe("2026-04-06");
	});

	it("gives an undone dated item the recruit's upcoming session, and no other item one", async () => {
		const ella = await signedUp("Ella Villanueva", DIVINA, "2026-09-01");
		const jun = await signedUp("Jun Reyes", DIVINA, "2026-09-02");
		await ticked(ella, ["career-preview-attended"]);
		await db.insert(recruitSession).values([
			{
				id: "session-exam",
				itemId: "exam-sitting",
				heldOn: "2026-10-02",
				startsAt: "14:00",
				place: "Makati",
				createdOn: "2026-09-20",
			},
			// held yesterday: past, so no longer shown
			{
				id: "session-ilt-1",
				itemId: "rop-1-ilt-1",
				heldOn: "2026-09-23",
				place: null,
				createdOn: "2026-09-10",
			},
			// held today: still ahead of the recruit
			{
				id: "session-ilt-2",
				itemId: "rop-1-ilt-2",
				heldOn: TODAY,
				place: null,
				meetingLink: "https://meet.example.test/ilt-2",
				createdOn: "2026-09-10",
			},
			// the item already done
			{
				id: "session-preview",
				itemId: "career-preview-attended",
				heldOn: "2026-10-01",
				place: "Ortigas",
				createdOn: "2026-09-20",
			},
			// jun's alone
			{
				id: "session-debriefing",
				itemId: "mtm-debriefing-attended",
				heldOn: "2026-10-05",
				place: "Makati",
				createdOn: "2026-09-20",
			},
		]);
		await db.insert(recruitSessionMember).values([
			{ sessionId: "session-exam", recruitId: ella },
			{ sessionId: "session-ilt-1", recruitId: ella },
			{ sessionId: "session-ilt-2", recruitId: ella },
			{ sessionId: "session-preview", recruitId: ella },
			{ sessionId: "session-exam", recruitId: jun },
			{ sessionId: "session-debriefing", recruitId: jun },
		]);

		const sessions = (await readRecruit(db, ella, TODAY))?.groups
			.flatMap((group) => group.items)
			.filter((item) => item.session !== null)
			.map(({ id, session }) => ({ id, session }));

		expect(sessions).toEqual([
			{
				id: "exam-sitting",
				session: {
					sessionId: "session-exam",
					heldOn: "2026-10-02",
					startsAt: "14:00",
					place: "Makati",
					meetingLink: null,
				},
			},
			{
				id: "rop-1-ilt-2",
				session: {
					sessionId: "session-ilt-2",
					heldOn: TODAY,
					startsAt: null,
					place: null,
					meetingLink: "https://meet.example.test/ilt-2",
				},
			},
		]);
	});

	it("gives a recruit added by hand under the name typed, off the app, with no email", async () => {
		const rosa = await addedByHand("Rosa Lim", DIVINA, "2026-09-20");

		const page = await readRecruit(db, rosa, TODAY);

		expect(page).toMatchObject({
			name: "Rosa Lim",
			email: null,
			onApp: false,
			signedIn: false,
			isAgent: false,
			facebook: null,
			via: "added",
		});
	});

	it("names the route a done career preview came by, and no route on any other item", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await db.insert(recruitItem).values([
			{
				recruitId: jun,
				itemId: "career-preview-attended",
				doneOn: "2026-04-03",
				via: "table-top",
			},
			{ recruitId: jun, itemId: "application-tin", doneOn: "2026-04-04" },
		]);

		expect(await progressOn(jun, "career-preview-attended")).toEqual({
			doneOn: "2026-04-03",
			receiptNumber: null,
			via: "table-top",
		});
		expect(await progressOn(jun, "application-tin")).toEqual({
			doneOn: "2026-04-04",
			receiptNumber: null,
			via: null,
		});
	});

	it("answers null for an id no recruit holds", async () => {
		await expect(readRecruit(db, "recruit-nobody", TODAY)).resolves.toBeNull();
	});
});

const TODAY = "2026-09-24";

/** the admin writes unless a test says otherwise */
const asAdmin = { actor: "admin" } as const;

const progressOn = async (recruitId: string, itemId: string) =>
	(await readRecruit(db, recruitId, TODAY))?.groups
		.flatMap((group) => group.items)
		.find((item) => item.id === itemId)?.progress;

describe("tickRecruitItem", () => {
	it("ticks a plain item on today's manila date", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: jun, itemId: "application-tin" },
			TODAY,
		);

		expect(outcome).toMatchObject({ ok: true });
		expect(await progressOn(jun, "application-tin")).toEqual({
			doneOn: TODAY,
			receiptNumber: null,
			via: null,
		});
	});

	it("records no route for a career preview ticked from the recruit's page, nor for any other item", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		for (const itemId of ["career-preview-attended", "application-tin"]) {
			await tickRecruitItem(
				db,
				{ actor: "um", recruitId: jun, itemId, doneOn: "2026-03-30" },
				TODAY,
			);
		}

		expect(
			await db
				.select({ itemId: recruitItem.itemId, via: recruitItem.via })
				.from(recruitItem)
				.where(eq(recruitItem.recruitId, jun))
				.orderBy(recruitItem.itemId),
		).toEqual([
			{ itemId: "application-tin", via: null },
			{ itemId: "career-preview-attended", via: null },
		]);
	});

	it("keeps a career preview's route when the tick corrects one already done", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await db.insert(recruitItem).values({
			recruitId: jun,
			itemId: "career-preview-attended",
			doneOn: "2026-03-29",
			via: "table-top",
		});

		await tickRecruitItem(
			db,
			{
				actor: "um",
				recruitId: jun,
				itemId: "career-preview-attended",
				doneOn: "2026-03-30",
			},
			TODAY,
		);

		expect(
			await db
				.select({ doneOn: recruitItem.doneOn, via: recruitItem.via })
				.from(recruitItem)
				.where(eq(recruitItem.recruitId, jun)),
		).toEqual([{ doneOn: "2026-03-30", via: "table-top" }]);
	});

	it("refuses a receipt number on a plain tick, and records nothing", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{
				...asAdmin,
				recruitId: jun,
				itemId: "application-tin",
				receiptNumber: "0041187",
			},
			TODAY,
		);

		expect(outcome).toEqual({ ok: false, reason: "receipt_not_taken" });
		expect(await progressOn(jun, "application-tin")).toBeNull();
	});

	it("records a dated item on the date given, and refuses one with none", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const sitting = { ...asAdmin, recruitId: jun, itemId: "exam-sitting" };

		const undated = await tickRecruitItem(db, sitting, TODAY);
		const dated = await tickRecruitItem(
			db,
			{ ...sitting, doneOn: "2026-04-22" },
			TODAY,
		);

		expect(undated).toEqual({ ok: false, reason: "date_required" });
		expect(dated).toMatchObject({ ok: true });
		expect(await progressOn(jun, "exam-sitting")).toEqual({
			doneOn: "2026-04-22",
			receiptNumber: null,
			via: null,
		});
	});

	it("refuses a receipt number on a dated item", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{
				...asAdmin,
				recruitId: jun,
				itemId: "rop-1-ilt-1",
				doneOn: "2026-05-20",
				receiptNumber: "0041187",
			},
			TODAY,
		);

		expect(outcome).toEqual({ ok: false, reason: "receipt_not_taken" });
	});

	it("records a payment as its date and receipt number, and refuses either missing", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const fee = { ...asAdmin, recruitId: jun, itemId: "exam-fee" };

		const noReceipt = await tickRecruitItem(
			db,
			{ ...fee, doneOn: "2026-04-11" },
			TODAY,
		);
		const noDate = await tickRecruitItem(
			db,
			{ ...fee, receiptNumber: "0041187" },
			TODAY,
		);
		const paid = await tickRecruitItem(
			db,
			{ ...fee, doneOn: "2026-04-11", receiptNumber: "0041187" },
			TODAY,
		);

		expect(noReceipt).toEqual({ ok: false, reason: "receipt_required" });
		expect(noDate).toEqual({ ok: false, reason: "date_required" });
		expect(paid).toMatchObject({ ok: true });
		expect(await progressOn(jun, "exam-fee")).toEqual({
			doneOn: "2026-04-11",
			receiptNumber: "0041187",
			via: null,
		});
	});

	it("refuses date coded, which the agent list import carries", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{
				...asAdmin,
				recruitId: jun,
				itemId: "coding-date-coded",
				doneOn: "2026-06-03",
			},
			TODAY,
		);

		expect(outcome).toEqual({ ok: false, reason: "from_import" });
		expect(await progressOn(jun, "coding-date-coded")).toBeNull();
	});

	it("refuses agent code, which only the typed code sets", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: jun, itemId: "coding-agent-code" },
			TODAY,
		);

		expect(outcome).toEqual({ ok: false, reason: "set_by_agent_code" });
		expect((await readRecruit(db, jun, TODAY))?.done).toBe(0);
	});

	it("replaces a done item's date and receipt when it is ticked again", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const fee = { ...asAdmin, recruitId: jun, itemId: "mtm-debriefing-paid" };
		await tickRecruitItem(
			db,
			{ ...fee, doneOn: "2026-05-02", receiptNumber: "0041187" },
			TODAY,
		);

		const corrected = await tickRecruitItem(
			db,
			{ ...fee, doneOn: "2026-05-03", receiptNumber: "0041188" },
			TODAY,
		);

		expect(corrected).toMatchObject({ ok: true });
		expect(await progressOn(jun, "mtm-debriefing-paid")).toEqual({
			doneOn: "2026-05-03",
			receiptNumber: "0041188",
			via: null,
		});
	});

	it("refuses a date after today's, on every kind that takes one", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const tomorrow = "2026-09-25";

		const outcomes = await Promise.all([
			tickRecruitItem(
				db,
				{
					...asAdmin,
					recruitId: jun,
					itemId: "application-tin",
					doneOn: tomorrow,
				},
				TODAY,
			),
			tickRecruitItem(
				db,
				{
					...asAdmin,
					recruitId: jun,
					itemId: "exam-sitting",
					doneOn: tomorrow,
				},
				TODAY,
			),
			tickRecruitItem(
				db,
				{
					...asAdmin,
					recruitId: jun,
					itemId: "btc-paid",
					doneOn: tomorrow,
					receiptNumber: "0041187",
				},
				TODAY,
			),
		]);
		const onToday = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: jun, itemId: "exam-sitting", doneOn: TODAY },
			TODAY,
		);

		expect(outcomes).toEqual(
			Array(3).fill({ ok: false, reason: "future_day" }),
		);
		expect(onToday).toMatchObject({ ok: true });
		expect((await readRecruit(db, jun, TODAY))?.done).toBe(1);
	});

	it("refuses an id no recruit holds and an id no item holds", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const noRecruit = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: "recruit-nobody", itemId: "application-tin" },
			TODAY,
		);
		const noItem = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: jun, itemId: "application-nbi" },
			TODAY,
		);

		expect(noRecruit).toEqual({ ok: false, reason: "unknown_recruit" });
		expect(noItem).toEqual({ ok: false, reason: "unknown_item" });
	});

	it("refuses an agent, even one past the screen's guard", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{ actor: "agent", recruitId: jun, itemId: "application-tin" },
			TODAY,
		);

		expect(outcome).toEqual({ ok: false, reason: "agent_seat" });
		expect(await progressOn(jun, "application-tin")).toBeNull();
	});

	it("names the group a tick completes, for the step email, and no group otherwise", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const onJun = (itemId: string) => ({ ...asAdmin, recruitId: jun, itemId });
		await ticked(jun, ["application-e-licensing-form", "application-valid-id"]);

		const short = await tickRecruitItem(db, onJun("application-tin"), TODAY);
		const last = await tickRecruitItem(db, onJun("application-sss"), TODAY);
		const correction = await tickRecruitItem(
			db,
			{ ...onJun("application-sss"), doneOn: "2026-09-20" },
			TODAY,
		);

		expect(short).toEqual({ ok: true, completedGroup: null });
		expect(last).toEqual({ ok: true, completedGroup: "application" });
		expect(correction).toEqual({ ok: true, completedGroup: null });
	});

	it("completes an ic recruit's exam group without the iiap-only items", async () => {
		const ana = await signedUp("Ana Cruz", DIVINA, "2026-02-28");
		await db
			.update(recruit)
			.set({ examRoute: "ic-online" })
			.where(eq(recruit.id, ana));
		const examItems = everyTickable.filter(
			(id) => id.startsWith("exam-") && !IIAP_ONLY.includes(id),
		);
		await ticked(
			ana,
			examItems.filter((id) => id !== "exam-results"),
		);

		const outcome = await tickRecruitItem(
			db,
			{ ...asAdmin, recruitId: ana, itemId: "exam-results" },
			TODAY,
		);

		expect(outcome).toEqual({ ok: true, completedGroup: "exam" });
	});

	it("lets the um tick as the admin does", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcome = await tickRecruitItem(
			db,
			{ actor: "um", recruitId: jun, itemId: "application-tin" },
			TODAY,
		);

		expect(outcome).toMatchObject({ ok: true });
	});
});

describe("untickRecruitItem", () => {
	it("removes the item's record, receipt and all", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await tickRecruitItem(
			db,
			{
				...asAdmin,
				recruitId: jun,
				itemId: "btc-paid",
				doneOn: "2026-05-16",
				receiptNumber: "0041187",
			},
			TODAY,
		);

		const outcome = await untickRecruitItem(db, {
			...asAdmin,
			recruitId: jun,
			itemId: "btc-paid",
		});

		expect(outcome).toEqual({ ok: true });
		expect(await progressOn(jun, "btc-paid")).toBeNull();
	});

	it("refuses the coding pair, which no tick set", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		const onJun = (itemId: string) => ({ ...asAdmin, recruitId: jun, itemId });

		expect(await untickRecruitItem(db, onJun("coding-date-coded"))).toEqual({
			ok: false,
			reason: "from_import",
		});
		expect(await untickRecruitItem(db, onJun("coding-agent-code"))).toEqual({
			ok: false,
			reason: "set_by_agent_code",
		});
	});

	it("refuses an unknown recruit or item, and an agent", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");
		await ticked(jun, ["application-tin"]);

		const outcomes = [
			await untickRecruitItem(db, {
				...asAdmin,
				recruitId: "recruit-nobody",
				itemId: "application-tin",
			}),
			await untickRecruitItem(db, {
				...asAdmin,
				recruitId: jun,
				itemId: "application-nbi",
			}),
			await untickRecruitItem(db, {
				actor: "agent",
				recruitId: jun,
				itemId: "application-tin",
			}),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "unknown_item" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect(await progressOn(jun, "application-tin")).not.toBeNull();
	});
});

describe("setRecruitExamRoute", () => {
	it("names the recruit's route, and clears it", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const named = await setRecruitExamRoute(db, {
			...asAdmin,
			recruitId: jun,
			route: "iiap-offsite-trad",
		});
		const routeNamed = (await readRecruit(db, jun, TODAY))?.examRoute;
		const cleared = await setRecruitExamRoute(db, {
			...asAdmin,
			recruitId: jun,
			route: null,
		});

		expect([named, cleared]).toEqual([{ ok: true }, { ok: true }]);
		expect(routeNamed).toBe("iiap-offsite-trad");
		expect((await readRecruit(db, jun, TODAY))?.examRoute).toBeNull();
	});

	it("refuses an unknown recruit, and an agent", async () => {
		const jun = await signedUp("Jun Dela Pena", DIVINA, "2026-03-28");

		const outcomes = [
			await setRecruitExamRoute(db, {
				...asAdmin,
				recruitId: "recruit-nobody",
				route: "ic-online",
			}),
			await setRecruitExamRoute(db, {
				actor: "agent",
				recruitId: jun,
				route: "ic-online",
			}),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect((await readRecruit(db, jun, TODAY))?.examRoute).toBeNull();
	});
});

describe("setRecruitAgentCode", () => {
	it("types the recruit's code, which does the agent code item, and clears it", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		const typing = { ...asAdmin, recruitId: mark };

		const typed = await setRecruitAgentCode(db, {
			...typing,
			agentCode: "71009999",
		});
		const page = await readRecruit(db, mark, TODAY);
		const cleared = await setRecruitAgentCode(db, {
			...typing,
			agentCode: null,
		});

		expect([typed, cleared]).toEqual([{ ok: true }, { ok: true }]);
		expect(page).toMatchObject({ agentCode: "71009999", done: 1 });
		expect(await readRecruit(db, mark, TODAY)).toMatchObject({
			agentCode: null,
			done: 0,
		});
	});

	it("types a code on a recruit added by hand, and names them when another recruit reaches for it", async () => {
		const rosa = await addedByHand("Rosa Lim", DIVINA, "2026-09-20");
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");

		const typed = await setRecruitAgentCode(db, {
			...asAdmin,
			recruitId: rosa,
			agentCode: "71009999",
		});
		const reached = await setRecruitAgentCode(db, {
			...asAdmin,
			recruitId: mark,
			agentCode: "71009999",
		});

		expect(typed).toEqual({ ok: true });
		expect(reached).toEqual({
			ok: false,
			reason: "agent_code_taken",
			holder: { id: rosa, name: "Rosa Lim" },
		});
	});

	it("takes the code the recruit already holds again", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		const typing = { ...asAdmin, recruitId: mark, agentCode: "71009999" };
		await setRecruitAgentCode(db, typing);

		await expect(setRecruitAgentCode(db, typing)).resolves.toEqual({
			ok: true,
		});
	});

	it("refuses a code another recruit holds, naming them", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		const ana = await signedUp("Ana Cruz", DIVINA, "2026-02-28");
		await setRecruitAgentCode(db, {
			...asAdmin,
			recruitId: mark,
			agentCode: "71009999",
		});

		const outcome = await setRecruitAgentCode(db, {
			...asAdmin,
			recruitId: ana,
			agentCode: "71009999",
		});

		expect(outcome).toEqual({
			ok: false,
			reason: "agent_code_taken",
			holder: { id: mark, name: "Mark Villanueva" },
		});
		expect((await readRecruit(db, ana, TODAY))?.agentCode).toBeNull();
	});

	it("refuses a code a seat carries", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");

		const outcome = await setRecruitAgentCode(db, {
			...asAdmin,
			recruitId: mark,
			agentCode: DIVINA,
		});

		expect(outcome).toEqual({
			ok: false,
			reason: "agent_code_is_a_seat",
			seat: { name: "Divina Grace Espino" },
		});
		expect((await readRecruit(db, mark, TODAY))?.agentCode).toBeNull();
	});

	it("refuses an unknown recruit, and an agent", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");

		const outcomes = [
			await setRecruitAgentCode(db, {
				...asAdmin,
				recruitId: "recruit-nobody",
				agentCode: "71009999",
			}),
			await setRecruitAgentCode(db, {
				actor: "agent",
				recruitId: mark,
				agentCode: "71009999",
			}),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "unknown_recruit" },
			{ ok: false, reason: "agent_seat" },
		]);
		expect((await readRecruit(db, mark, TODAY))?.agentCode).toBeNull();
	});

	it("refuses a recruit made an agent, keeping the code their seat carries", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		await coded(mark, "71009999");
		await convertRecruitToAgent(db, { ...asAdmin, recruitId: mark });

		const outcomes = [
			await setRecruitAgentCode(db, {
				...asAdmin,
				recruitId: mark,
				agentCode: "71008888",
			}),
			await setRecruitAgentCode(db, {
				...asAdmin,
				recruitId: mark,
				agentCode: null,
			}),
		];

		expect(outcomes).toEqual([
			{ ok: false, reason: "already_a_seat" },
			{ ok: false, reason: "already_a_seat" },
		]);
		expect((await readRecruit(db, mark, TODAY))?.agentCode).toBe("71009999");
	});

	it("reads the recruit made an agent as one, and a recruit not yet as none", async () => {
		const mark = await signedUp("Mark Villanueva", DIVINA, "2026-02-20");
		const ana = await signedUp("Ana Cruz", DIVINA, "2026-02-28");
		await coded(mark, "71009999");
		await coded(ana, "71008888");

		await convertRecruitToAgent(db, { ...asAdmin, recruitId: mark });

		expect([
			(await readRecruit(db, mark, TODAY))?.isAgent,
			(await readRecruit(db, ana, TODAY))?.isAgent,
		]).toEqual([true, false]);
	});
});

/** the code typed, and the agent list's appointment date for it */
async function coded(recruitId: string, agentCode: string) {
	await setRecruitAgentCode(db, { ...asAdmin, recruitId, agentCode });
	await db.insert(agent).values({ agentCode, appointmentDate: "2026-03-10" });
}

describe("convertRecruitToAgent", () => {
	it("refuses a coded recruit added by hand, who has no sign-in to seat", async () => {
		const rosa = await addedByHand("Rosa Lim", DIVINA, "2026-09-20");
		await coded(rosa, "71009999");

		await expect(
			convertRecruitToAgent(db, { ...asAdmin, recruitId: rosa }),
		).resolves.toEqual({ ok: false, reason: "not_on_app" });
	});
});
