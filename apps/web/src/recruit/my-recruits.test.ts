import { defaultParseSearch } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { recruitSignUpInput } from "@/auth/recruit-inputs";
import { signUpRecruit } from "@/auth/recruits.server";
import { createDb, type Db } from "@/db/client";
import {
	agent,
	joinLink,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { joinSearch, signUpFromLink } from "./join-link";
import { ensureJoinLink } from "./join-link.server";
import { readMyRecruitsAs } from "./my-recruits.server";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

const TODAY = "2026-09-24";
const ORIGIN = "https://unit.example";
const DIVINA = "71000001";
const BEN = "71000003";

beforeEach(async () => {
	await db.batch([
		db.delete(recruitSessionMember),
		db.delete(recruitSession),
		db.delete(recruitItem),
		db.delete(recruit),
		db.delete(user),
		db.delete(joinLink),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: DIVINA, name: "ESPINO, DIVINA GRACE" },
		{ agentCode: BEN, name: "LIM, BEN" },
	]);
});

/**
 * someone who signed up from an agent's link and has since signed in, unless `verified` is false;
 * `at` orders two sign-ups on one manila day
 */
async function signedUp(
	name: string,
	invitedBy: string,
	signedUpOn: string,
	fields: { via?: "link" | "qr"; at?: number; verified?: boolean } = {},
) {
	const id = `user-${name}`;
	await db.insert(user).values({
		id,
		name,
		email: `${name}@example.test`,
		emailVerified: fields.verified ?? true,
		role: "recruit",
		status: "active",
		createdAt: new Date(fields.at ?? Date.parse(signedUpOn)),
	});
	await db.insert(recruit).values({
		id: `recruit-${name}`,
		userId: id,
		invitedBy,
		via: fields.via ?? "link",
		facebook: `fb.com/${name}`,
		signedUpOn,
	});
}

it("lists the agent's own recruits newest first, each with its address and where it stands on the journey", async () => {
	await signedUp("Carla Sison", DIVINA, "2026-08-23");
	await signedUp("Liza Ramos", DIVINA, "2026-09-07", { via: "qr" });
	await signedUp("Jun Dela Pena", DIVINA, "2026-09-16");
	await signedUp("Mark Villanueva", BEN, "2026-09-20");
	await db.insert(recruitItem).values([
		{
			recruitId: "recruit-Liza Ramos",
			itemId: "career-preview-attended",
			doneOn: "2026-09-10",
		},
		{
			recruitId: "recruit-Liza Ramos",
			itemId: "application-e-licensing-form",
			doneOn: "2026-09-12",
		},
	]);
	await db
		.insert(agent)
		.values({ agentCode: "71009999", appointmentDate: "2026-09-20" });
	await db
		.update(recruit)
		.set({ agentCode: "71009999" })
		.where(eq(recruit.id, "recruit-Carla Sison"));

	const read = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);

	expect(read?.recruits.map(({ name }) => name)).toEqual([
		"Jun Dela Pena",
		"Liza Ramos",
		"Carla Sison",
	]);
	expect(read?.recruits[1]).toEqual({
		id: "recruit-Liza Ramos",
		name: "Liza Ramos",
		email: "Liza Ramos@example.test",
		onApp: true,
		signedIn: true,
		invitedBy: { agentCode: DIVINA, name: "ESPINO, DIVINA GRACE" },
		via: "qr",
		signedUpOn: "2026-09-07",
		examRoute: null,
		agentCode: null,
		codedOn: null,
		currentGroup: "application",
		nextItem: { id: "application-valid-id", name: "Proof of valid ID" },
		nowAt: { itemName: "Proof of valid ID", sessionOn: null },
		done: 2,
		total: 25,
	});
	expect(read?.recruits[2]).toMatchObject({
		agentCode: "71009999",
		codedOn: "2026-09-20",
		done: 2,
	});
});

it("lists two sign-ups on one manila day in the order they happened, the later first", async () => {
	await signedUp("Early", DIVINA, TODAY, {
		at: Date.parse("2026-09-24T01:00:00Z"),
	});
	await signedUp("Late", DIVINA, TODAY, {
		at: Date.parse("2026-09-24T09:00:00Z"),
	});

	const read = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);

	expect(read?.recruits.map(({ name }) => name)).toEqual(["Late", "Early"]);
});

it("heads the page with the agent's own link, plain and for the qr", async () => {
	await signedUp("Carla Sison", DIVINA, "2026-08-23");
	await signedUp("Liza Ramos", DIVINA, "2026-09-07");
	await signedUp("Mark Villanueva", BEN, "2026-09-20");

	const read = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);

	const token = await ensureJoinLink(db, DIVINA, TODAY);
	expect(read).toMatchObject({
		joinUrl: `https://unit.example/join/${token}`,
		qrUrl: `https://unit.example/join/${token}?via=qr`,
	});
});

it("gives the agent one link on every load and another agent a different one, neither naming a code", async () => {
	const first = await readMyRecruitsAs(
		db,
		{ agentCode: DIVINA },
		TODAY,
		ORIGIN,
	);
	const again = await readMyRecruitsAs(
		db,
		{ agentCode: DIVINA },
		TODAY,
		ORIGIN,
	);
	const bens = await readMyRecruitsAs(db, { agentCode: BEN }, TODAY, ORIGIN);

	expect(again?.joinUrl).toBe(first?.joinUrl);
	expect(bens?.joinUrl).not.toBe(first?.joinUrl);
	for (const read of [first, bens]) {
		expect(read?.joinUrl).toMatch(/^https:\/\/unit\.example\/join\/[\w-]{22}$/);
		expect(`${read?.joinUrl} ${read?.qrUrl}`).not.toMatch(/7100000[13]/);
	}
});

/** what the emailed sign-in code does to the row: the recruit has proven the address */
const signIn = (email: string) =>
	db.update(user).set({ emailVerified: true }).where(eq(user.email, email));

it("lists a recruit only once they have signed in", async () => {
	await signedUp("Liza Ramos", DIVINA, "2026-09-07", { verified: false });
	const before = await readMyRecruitsAs(
		db,
		{ agentCode: DIVINA },
		TODAY,
		ORIGIN,
	);
	expect(before).toMatchObject({ recruits: [] });

	await signIn("Liza Ramos@example.test");

	const after = await readMyRecruitsAs(
		db,
		{ agentCode: DIVINA },
		TODAY,
		ORIGIN,
	);
	expect(after).toMatchObject({
		recruits: [{ name: "Liza Ramos" }],
	});
});

it("lists a recruit the agent added by hand, off the app, and none another agent added", async () => {
	await db.insert(recruit).values([
		{
			id: "recruit-rosa",
			name: "Rosa Lim",
			invitedBy: DIVINA,
			via: "added",
			signedUpOn: "2026-09-20",
		},
		{
			id: "recruit-noel",
			name: "Noel Tan",
			invitedBy: BEN,
			via: "added",
			signedUpOn: "2026-09-20",
		},
	]);

	const read = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);

	expect(read?.recruits).toEqual([
		expect.objectContaining({
			id: "recruit-rosa",
			name: "Rosa Lim",
			email: null,
			onApp: false,
			signedIn: false,
			via: "added",
			nowAt: { itemName: "Career preview", sessionOn: null },
		}),
	]);
});

it("books the step the recruit is now at to its upcoming session, and no past or other step's one", async () => {
	await signedUp("Carla Sison", DIVINA, "2026-08-23");
	await signedUp("Liza Ramos", DIVINA, "2026-09-07");
	await db.insert(recruitSession).values([
		{
			id: "session-preview",
			itemId: "career-preview-attended",
			heldOn: "2026-10-04",
			createdOn: "2026-09-20",
		},
		{
			id: "session-preview-past",
			itemId: "career-preview-attended",
			heldOn: "2026-09-20",
			createdOn: "2026-09-10",
		},
		{
			id: "session-exam",
			itemId: "exam-sitting",
			heldOn: "2026-10-09",
			createdOn: "2026-09-20",
		},
	]);
	await db.insert(recruitSessionMember).values([
		{ sessionId: "session-preview", recruitId: "recruit-Carla Sison" },
		{ sessionId: "session-preview-past", recruitId: "recruit-Liza Ramos" },
		{ sessionId: "session-exam", recruitId: "recruit-Liza Ramos" },
	]);

	const read = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);

	expect(read?.recruits.map(({ name, nowAt }) => ({ name, nowAt }))).toEqual([
		{
			name: "Liza Ramos",
			nowAt: { itemName: "Career preview", sessionOn: null },
		},
		{
			name: "Carla Sison",
			nowAt: { itemName: "Career preview", sessionOn: "2026-10-04" },
		},
	]);
});

it("gives a seat with no agent code no page, since it has no link to share", async () => {
	expect(
		await readMyRecruitsAs(db, { agentCode: null }, TODAY, ORIGIN),
	).toBeNull();
});

it("credits a sign-up made on the agent's qr to that agent, by the qr, and to no one else", async () => {
	await db.insert(user).values({
		id: `seat-${DIVINA}`,
		name: "Divina Grace Espino",
		email: "divina@example.test",
		role: "agent",
		status: "active",
		agentCode: DIVINA,
	});
	const page = await readMyRecruitsAs(db, { agentCode: DIVINA }, TODAY, ORIGIN);
	const scanned = new URL(page?.qrUrl ?? "");
	const [, token] = scanned.pathname.match(/^\/join\/([^/]+)$/) ?? [];
	const { via } = joinSearch.parse(defaultParseSearch(scanned.search));
	if (!token) throw new Error(`no token in ${scanned.href}`);

	const outcome = await signUpRecruit(
		{ db, today: TODAY, sendSignIn: vi.fn(async () => undefined) },
		recruitSignUpInput.parse(
			signUpFromLink(
				{ token, via },
				{ name: "Jun Dela Pena", email: "jun@example.test", facebook: "" },
			),
		),
	);

	expect(outcome).toEqual({ ok: true });
	await signIn("jun@example.test");
	const divinas = await readMyRecruitsAs(
		db,
		{ agentCode: DIVINA },
		TODAY,
		ORIGIN,
	);
	expect(divinas).toMatchObject({
		recruits: [{ name: "Jun Dela Pena", via: "qr", signedUpOn: TODAY }],
	});
	const bens = await readMyRecruitsAs(db, { agentCode: BEN }, TODAY, ORIGIN);
	expect(bens).toMatchObject({ recruits: [] });
});
