import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
	adjustApproaches,
	readActivityWindow,
	readClientMoves,
	removeActivity,
} from "@/activity/activity.server";
import { CLIENT_STEPS, type ClientStep } from "@/activity/funnels";
import { createDb, type Db } from "@/db/client";
import { activity, agent, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	clientStatus,
	correctClientMoveAs,
	moveClient,
	moveClientAs,
	readClient,
	readClients,
	readMyClientPageAs,
	readMyClientsAs,
	removeClientMoveAs,
	startClient,
	startClientAs,
	updateClientDetailsAs,
} from "./clients.server";
import { startClientInput } from "./clients-inputs";

let d1: Awaited<ReturnType<typeof startD1>>;
let db: Db;

beforeAll(async () => {
	d1 = await startD1();
	db = createDb(d1.d1);
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

let codes = 0;

/** a fresh agent code per test, so one test's clients never reach another's list */
async function seedAgent() {
	codes += 1;
	const agentCode = `7400${String(codes).padStart(4, "0")}`;
	await db.insert(agent).values({ agentCode });
	return agentCode;
}

let ums = 0;

/** the unit's one um, a fresh one per test so one test's credit never lands in another's window */
async function seedUm() {
	ums += 1;
	const agentCode = await seedAgent();
	await db.update(user).set({ role: "agent" }).where(eq(user.role, "um"));
	await db.insert(user).values({
		id: `um-${ums}`,
		name: `UM ${ums}`,
		email: `um${ums}@example.test`,
		role: "um",
		status: "active",
		agentCode,
	});
	return agentCode;
}

const owner = (agentCode: string) => ({ agentCode, role: "agent" as const });

it("starts a client from a scheduled appointment and reads it back to the agent who logged it", async () => {
	const agentCode = await seedAgent();

	const started = await startClient(db, {
		agentCode,
		alias: "Doc from the gym",
		occupationId: "doctor",
		warmth: "warm",
		referrerAlias: "Kuya Ben",
		scheduledOn: "2026-09-25",
	});

	expect(await readClients(db, agentCode, owner(agentCode))).toEqual([
		{
			id: started.id,
			alias: "Doc from the gym",
			occupationId: "doctor",
			occupationOther: null,
			warmth: "warm",
			referrerAlias: "Kuya Ben",
			scheduledOn: "2026-09-25",
			status: "scheduled",
			movedOn: null,
		},
	]);
});

const TODAY = "2026-09-18";
const WHOLE_MONTH = { start: "2026-09-01", end: "2026-09-30" };

it("records a client's funnel moves as activities with their dates, and derives the status from them", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, {
		agentCode,
		alias: "Teacher Ana",
		scheduledOn: "2026-09-10",
	});

	const presented = await moveClient(
		db,
		{ agentCode, clientId: started.id, step: "presented", date: "2026-09-12" },
		TODAY,
	);
	await moveClient(
		db,
		{ agentCode, clientId: started.id, step: "closed", date: "2026-09-16" },
		TODAY,
	);

	expect(presented).toMatchObject({
		ok: true,
		activity: {
			date: "2026-09-12",
			funnelStep: "presented",
			clientId: started.id,
			recordedBy: "client_move",
		},
	});
	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "closed",
		moves: [
			{ step: "presented", date: "2026-09-12" },
			{ step: "closed", date: "2026-09-16" },
		],
	});
});

it("refuses a move on a client that is not the agent's, without saying it exists", async () => {
	const ownerCode = await seedAgent();
	const otherCode = await seedAgent();
	const started = await startClient(db, {
		agentCode: ownerCode,
		alias: "Nurse Joy",
	});

	expect(
		await moveClient(
			db,
			{
				agentCode: otherCode,
				clientId: started.id,
				step: "presented",
				date: TODAY,
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_client" });
});

/** the same client, read by the three seats that could ask for it */
async function seedClientOf(agentCode: string) {
	const started = await startClient(db, {
		agentCode,
		alias: "Kapitbahay",
		referrerAlias: "Tita Lyn",
		occupationOther: "barangay tanod",
	});
	await moveClient(
		db,
		{ agentCode, clientId: started.id, step: "presented", date: TODAY },
		TODAY,
	);
	return started.id;
}

it("returns both aliases to the agent who owns the client", async () => {
	const agentCode = await seedAgent();
	const clientId = await seedClientOf(agentCode);

	expect(await readClient(db, clientId, owner(agentCode))).toMatchObject({
		alias: "Kapitbahay",
		referrerAlias: "Tita Lyn",
	});
});

it("shows the um the occupation and the status, and neither alias", async () => {
	const agentCode = await seedAgent();
	const clientId = await seedClientOf(agentCode);
	const um = { agentCode: null, role: "um" as const };

	expect(await readClient(db, clientId, um)).toMatchObject({
		alias: null,
		referrerAlias: null,
		occupationOther: "barangay tanod",
		status: "presented",
	});
	expect(await readClients(db, agentCode, um)).toEqual([
		expect.objectContaining({ alias: null, referrerAlias: null }),
	]);
});

it("shows another agent no client of the agent's at all, alias or otherwise", async () => {
	const agentCode = await seedAgent();
	const otherCode = await seedAgent();
	const clientId = await seedClientOf(agentCode);
	const other = { agentCode: otherCode, role: "agent" as const };

	expect(await readClient(db, clientId, other)).toBeUndefined();
	expect(await readClients(db, agentCode, other)).toEqual([]);
});

it("derives the status from the moves and stores it nowhere, so a correction moves it back", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Sir Rey" });
	const submitted = await moveClient(
		db,
		{ agentCode, clientId: started.id, step: "submitted", date: TODAY },
		TODAY,
	);
	if (!submitted.ok)
		throw new Error(`the move was refused: ${submitted.reason}`);

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "submitted",
	});

	await removeActivity(
		db,
		{ agentCode, activityId: submitted.activity.id },
		TODAY,
	);

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "scheduled",
		moves: [],
	});
});

it("has no status past submitted, so nothing a client carries can read as issued", () => {
	// *issued* is a unit figure from the import: no funnel step carries it and no status derives it
	expect(CLIENT_STEPS).toEqual(["presented", "closed", "submitted"]);
	expect(clientStatus(["submitted", "closed", "presented"])).toBe("submitted");
	expect(clientStatus([])).toBe("scheduled");
});

it("starts the client under the seat's own agent code, so nothing sent decides the owner", async () => {
	const agentCode = await seedAgent();

	const started = await startClientAs(
		db,
		{ agentCode },
		{ alias: "Doc from the gym", occupationId: "doctor", warmth: "warm" },
	);
	if (!started.ok) throw new Error(`the client was refused: ${started.reason}`);

	expect(await readClients(db, agentCode, owner(agentCode))).toEqual([
		expect.objectContaining({ id: started.id, alias: "Doc from the gym" }),
	]);
});

it("refuses a seat carrying no agent code, which owns no client to start", async () => {
	expect(
		await startClientAs(db, { agentCode: null }, { alias: "Sir Rey" }),
	).toEqual({ ok: false, reason: "no_agent_code" });
});

it("refuses an occupation the unit's list never offered, rather than failing on the key", async () => {
	const agentCode = await seedAgent();

	expect(
		await startClientAs(
			db,
			{ agentCode },
			{ alias: "Doc from the gym", occupationId: "astronaut" },
		),
	).toEqual({ ok: false, reason: "unknown_occupation" });
	expect(await readClients(db, agentCode, owner(agentCode))).toEqual([]);
});

it("starts a client from an alias alone, so occupation, warmth and referrer each stay skippable", async () => {
	const agentCode = await seedAgent();
	// the endpoint's own validator: what the sheet submits when the agent filled in nothing else
	const submitted = startClientInput.parse({ alias: "Kuya Ben" });

	const started = await startClientAs(db, { agentCode }, submitted);
	if (!started.ok) throw new Error(`the client was refused: ${started.reason}`);

	expect(await readClients(db, agentCode, owner(agentCode))).toEqual([
		{
			id: started.id,
			alias: "Kuya Ben",
			occupationId: null,
			occupationOther: null,
			warmth: null,
			referrerAlias: null,
			scheduledOn: null,
			status: "scheduled",
			movedOn: null,
		},
	]);
});

it("keeps a job typed under Other as the agent's own words, and reads the client Scheduled", async () => {
	const agentCode = await seedAgent();
	const submitted = startClientInput.parse({
		alias: "Tindera sa palengke",
		occupationOther: "barangay tanod",
		warmth: "cold",
		scheduledOn: "2026-09-30",
	});

	const started = await startClientAs(db, { agentCode }, submitted);
	if (!started.ok) throw new Error(`the client was refused: ${started.reason}`);

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		occupationId: null,
		occupationOther: "barangay tanod",
		scheduledOn: "2026-09-30",
		// an appointment and no presentation behind it: the floor, and never a step
		status: "scheduled",
		moves: [],
	});
});

it("lists the seat's own clients with the occupation resolved to the word the row reads", async () => {
	const agentCode = await seedAgent();
	const listed = await startClient(db, {
		agentCode,
		alias: "Doc from the gym",
		occupationId: "doctor",
		warmth: "warm",
		scheduledOn: "2026-09-25",
	});

	expect(await readMyClientsAs(db, owner(agentCode))).toEqual([
		{
			id: listed.id,
			alias: "Doc from the gym",
			occupation: "doctor",
			warmth: "warm",
			scheduledOn: "2026-09-25",
			status: "scheduled",
			movedOn: null,
		},
	]);
});

it("gives a second agent and the um none of the agent's clients, there being no owner code to send", async () => {
	const agentCode = await seedAgent();
	const otherCode = await seedAgent();
	await seedClientOf(agentCode);

	// the read's only scope is the seat it is answered for, so the second agent reads their own
	// list — empty — and never this one, whatever they send
	expect(await readMyClientsAs(db, owner(otherCode))).toEqual([]);
	// the um manages agents and so reads a named agent's rows alias-free through `readClients`;
	// this list names nobody, so what she reads here is her own — she counts her own day — and an
	// agent's clients are reachable through it at no code she could carry
	const umCode = await seedAgent();
	expect(await readMyClientsAs(db, { agentCode: umCode, role: "um" })).toEqual(
		[],
	);
	// a seat with no agent code at all owns no client to list
	expect(await readMyClientsAs(db, { agentCode: null, role: "um" })).toEqual(
		[],
	);
	expect(await readMyClientsAs(db, owner(agentCode))).toHaveLength(1);
});

it("carries each row's status derived from that client's own moves, and a typed job in the agent's words", async () => {
	const agentCode = await seedAgent();
	await startClient(db, {
		agentCode,
		alias: "Teacher Ana",
		occupationOther: "barangay tanod",
		scheduledOn: "2026-09-30",
	});
	const submitted = await startClient(db, { agentCode, alias: "Sir Rey" });
	const move = await moveClient(
		db,
		{ agentCode, clientId: submitted.id, step: "submitted", date: TODAY },
		TODAY,
	);
	if (!move.ok) throw new Error(`the move was refused: ${move.reason}`);

	const listed = await readMyClientsAs(db, owner(agentCode));

	// newest first, and each row's status is its own client's — submitted is the end of the path
	expect(listed.map((row) => [row.alias, row.status])).toEqual([
		["Sir Rey", "submitted"],
		["Teacher Ana", "scheduled"],
	]);
	expect(listed[1]?.occupation).toBe("barangay tanod");
});

it("dates each row by the step the client stands on rather than by the booking", async () => {
	const agentCode = await seedAgent();
	const booked = await startClient(db, {
		agentCode,
		alias: "Doc from the gym",
		scheduledOn: "2026-09-10",
	});
	await moveClient(
		db,
		{ agentCode, clientId: booked.id, step: "presented", date: "2026-09-12" },
		TODAY,
	);
	const scheduled = await startClient(db, {
		agentCode,
		alias: "Teacher Ana",
		scheduledOn: "2026-09-30",
	});

	expect(await readMyClientsAs(db, owner(agentCode))).toEqual([
		// a client with a meeting and nothing behind it has no step to date
		expect.objectContaining({ id: scheduled.id, movedOn: null }),
		expect.objectContaining({
			id: booked.id,
			status: "presented",
			scheduledOn: "2026-09-10",
			movedOn: "2026-09-12",
		}),
	]);
});

it("credits the um a presentation tags, and tells them they helped without naming the client", async () => {
	const agentCode = await seedAgent();
	const helper = await seedUm();
	const started = await startClient(db, {
		agentCode,
		alias: "Doc from the gym",
	});

	const move = await moveClientAs(
		db,
		{ agentCode },
		{
			clientId: started.id,
			step: "presented",
			date: "2026-09-16",
			helpedBy: helper,
		},
		TODAY,
	);

	expect(move).toMatchObject({
		ok: true,
		activity: {
			funnelStep: "presented",
			clientId: started.id,
			helpedBy: helper,
		},
	});
	expect(await readActivityWindow(db, helper, WHOLE_MONTH)).toMatchObject([
		{
			funnelStep: "presented",
			clientId: null,
			helpedBy: helper,
			helperCredit: true,
		},
	]);
});

it("refuses any agent but the um as the one a presentation was made with", async () => {
	const agentCode = await seedAgent();
	await seedUm();
	const senior = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Nurse Joy" });
	const present = (helpedBy: string) =>
		moveClientAs(
			db,
			{ agentCode },
			{ clientId: started.id, step: "presented", date: TODAY, helpedBy },
			TODAY,
		);

	// another unit agent, and a code from nowhere: the endpoint answers both alike
	expect(await present(senior)).toEqual({ ok: false, reason: "not_the_um" });
	expect(await present("70999999")).toEqual({
		ok: false,
		reason: "not_the_um",
	});
	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "scheduled",
	});
});

it("records only the step pressed, and refuses a second press of one already recorded", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Sir Rey" });
	const press = (step: ClientStep, date: string) =>
		moveClientAs(
			db,
			{ agentCode },
			{ clientId: started.id, step, date },
			TODAY,
		);

	expect(await press("submitted", "2026-09-16")).toMatchObject({ ok: true });

	// submitting implies neither of the two before it: a step nobody pressed is a step nobody made
	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "submitted",
		moves: [{ step: "submitted", date: "2026-09-16" }],
	});
	expect(await press("submitted", "2026-09-17")).toEqual({
		ok: false,
		reason: "step_already_recorded",
	});
	// and a step behind the one they stand on is still theirs to fill in afterwards
	expect(await press("presented", "2026-09-12")).toMatchObject({ ok: true });
});

it("writes one row and one refusal when one step is pressed twice at once", async () => {
	const agentCode = await seedAgent();
	const helperCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Ate Nene" });
	const press = () =>
		moveClient(
			db,
			{
				agentCode,
				clientId: started.id,
				step: "presented",
				date: TODAY,
				helpedBy: helperCode,
			},
			TODAY,
		);

	// two devices, or one request replayed: both reads see a client standing before the step
	const presses = await Promise.all([press(), press()]);

	expect(presses.filter((press) => press.ok)).toHaveLength(1);
	expect(presses.filter((press) => !press.ok)).toEqual([
		{ ok: false, reason: "step_already_recorded" },
	]);
	expect(await readClientMoves(db, { clientId: started.id })).toMatchObject([
		{ step: "presented", helpedBy: helperCode },
	]);
	// the tag is the whole of the helper's credit, so a second row would be a second payment
	expect(await readActivityWindow(db, helperCode, WHOLE_MONTH)).toMatchObject([
		{ helperCredit: true, funnelStep: "presented" },
	]);
});

it("refuses a seat carrying no agent code, which owns no client to move", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Kuya Ben" });

	expect(
		await moveClientAs(
			db,
			{ agentCode: null },
			{ clientId: started.id, step: "presented", date: TODAY },
			TODAY,
		),
	).toEqual({ ok: false, reason: "no_agent_code" });
});

it("updates the details entered at the presentation, so a mistyped alias is not permanent", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, {
		agentCode,
		alias: "Dok from the gym",
		occupationOther: "barangay tanod",
		warmth: "cold",
	});
	await moveClient(
		db,
		{ agentCode, clientId: started.id, step: "presented", date: "2026-09-12" },
		TODAY,
	);

	expect(
		await updateClientDetailsAs(
			db,
			{ agentCode },
			{
				clientId: started.id,
				alias: "Doc from the gym",
				occupationId: "doctor",
				warmth: "warm",
				referrerAlias: "Kuya Ben",
			},
		),
	).toEqual({ ok: true });

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		alias: "Doc from the gym",
		occupationId: "doctor",
		occupationOther: null,
		warmth: "warm",
		referrerAlias: "Kuya Ben",
		// the details are the client's own record; the moves behind them are untouched by an edit
		status: "presented",
		movedOn: "2026-09-12",
	});
});

it("takes the whole set the sheet submits, so a field emptied there is cleared here", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, {
		agentCode,
		alias: "Kuya Ben",
		occupationId: "doctor",
		warmth: "warm",
		referrerAlias: "Tita Lyn",
	});

	// what the sheet sends with every field but the alias blanked: a blank is dropped before parsing
	expect(
		await updateClientDetailsAs(
			db,
			{ agentCode },
			{ clientId: started.id, alias: "Kuya Ben" },
		),
	).toEqual({ ok: true });

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		occupationId: null,
		occupationOther: null,
		warmth: null,
		referrerAlias: null,
	});
});

it("refuses the details of a client that is not the seat's, without saying it exists", async () => {
	const ownerCode = await seedAgent();
	const otherCode = await seedAgent();
	const started = await startClient(db, {
		agentCode: ownerCode,
		alias: "Nurse Joy",
	});
	const edit = { clientId: started.id, alias: "Nurse Joyce" };

	expect(
		await updateClientDetailsAs(db, { agentCode: otherCode }, edit),
	).toEqual({
		ok: false,
		reason: "unknown_client",
	});
	expect(await updateClientDetailsAs(db, { agentCode: null }, edit)).toEqual({
		ok: false,
		reason: "no_agent_code",
	});
	expect(
		await updateClientDetailsAs(
			db,
			{ agentCode: ownerCode },
			{
				clientId: started.id,
				alias: "Nurse Joy",
				occupationId: "astronaut",
			},
		),
	).toEqual({ ok: false, reason: "unknown_occupation" });
	expect(await readClient(db, started.id, owner(ownerCode))).toMatchObject({
		alias: "Nurse Joy",
	});
});

/** one presentation of the seat's own, with the activity id a correction names it by */
async function pressed(press: {
	agentCode: string;
	clientId: string;
	date: string;
	helpedBy?: string;
	/** the day it was logged on, where that is not the day the correction is asked on */
	today?: string;
}) {
	const { agentCode, clientId, date, helpedBy, today = TODAY } = press;
	const move = await moveClientAs(
		db,
		{ agentCode },
		{ clientId, step: "presented", date, helpedBy },
		today,
	);
	if (!move.ok) throw new Error(`the move was refused: ${move.reason}`);
	return move.activity.id;
}

it("corrects a move's day inside the open month by superseding it, leaving the original written", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Teacher Ana" });
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-09-12",
	});

	expect(
		await correctClientMoveAs(
			db,
			{ agentCode },
			{ activityId, date: "2026-09-13" },
			TODAY,
		),
	).toMatchObject({
		ok: true,
		activity: { funnelStep: "presented", clientId: started.id },
	});

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "presented",
		moves: [{ step: "presented", date: "2026-09-13" }],
		movedOn: "2026-09-13",
	});
	// the correction is a later row that stands in the first one's place; nothing was erased
	expect(await rowsOn(started.id)).toBe(2);
});

it("takes the um's credit with the tag when a presentation is corrected off them", async () => {
	const agentCode = await seedAgent();
	const helper = await seedUm();
	const started = await startClient(db, { agentCode, alias: "Ate Bing" });
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-09-12",
		helpedBy: helper,
	});

	await correctClientMoveAs(
		db,
		{ agentCode },
		{ activityId, date: "2026-09-12" },
		TODAY,
	);

	expect(await readActivityWindow(db, helper, WHOLE_MONTH)).toEqual([]);
});

it("refuses a correction that would reopen a closed month, and the move stands as logged", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Sir Rey" });
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-07-12",
		today: "2026-07-12",
	});

	expect(
		await correctClientMoveAs(
			db,
			{ agentCode },
			{ activityId, date: "2026-07-13" },
			TODAY,
		),
	).toEqual({ ok: false, reason: "month_closed" });
	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		moves: [{ step: "presented", date: "2026-07-12" }],
	});
});

it("takes a wrongly pressed step back off the client, which frees the step to be pressed again", async () => {
	const agentCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Nurse Joy" });
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-09-12",
	});

	expect(
		await removeClientMoveAs(db, { agentCode }, { activityId }, TODAY),
	).toEqual({ ok: true });

	expect(await readClient(db, started.id, owner(agentCode))).toMatchObject({
		status: "scheduled",
		moves: [],
		movedOn: null,
	});
	expect(
		await pressed({ agentCode, clientId: started.id, date: "2026-09-13" }),
	).toEqual(expect.any(String));
});

it("refuses an activity that is no client's move on either path, whatever the caller sends", async () => {
	const agentCode = await seedAgent();
	const approach = await adjustApproaches(
		db,
		agentCode,
		{ date: TODAY, deltas: { sell: 1 } },
		TODAY,
	);
	if (!approach.ok) throw new Error("the approach was refused");
	const [logged] = await readActivityWindow(db, agentCode, WHOLE_MONTH);
	if (logged === undefined)
		throw new Error("expected the approach in the window");

	// an approach is the agent's own row and carries no client: this path is not a way to edit one
	expect(
		await correctClientMoveAs(
			db,
			{ agentCode },
			{ activityId: logged.id, date: "2026-09-17" },
			TODAY,
		),
	).toEqual({ ok: false, reason: "not_a_client_move" });
	expect(
		await removeClientMoveAs(
			db,
			{ agentCode },
			{ activityId: logged.id },
			TODAY,
		),
	).toEqual({ ok: false, reason: "not_a_client_move" });
	expect(await readActivityWindow(db, agentCode, WHOLE_MONTH)).toMatchObject([
		{ id: logged.id, funnelStep: "approached", date: TODAY },
	]);
});

it("refuses a move of another agent's, and one no row carries, with the same reason", async () => {
	const ownerCode = await seedAgent();
	const otherCode = await seedAgent();
	const started = await startClient(db, {
		agentCode: ownerCode,
		alias: "Kapitbahay",
	});
	const activityId = await pressed({
		agentCode: ownerCode,
		clientId: started.id,
		date: "2026-09-12",
	});
	const absent = "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91";

	expect(
		await correctClientMoveAs(
			db,
			{ agentCode: otherCode },
			{ activityId, date: TODAY },
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
	expect(
		await removeClientMoveAs(
			db,
			{ agentCode: otherCode },
			{ activityId },
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
	expect(
		await removeClientMoveAs(
			db,
			{ agentCode: ownerCode },
			{ activityId: absent },
			TODAY,
		),
	).toEqual({ ok: false, reason: "unknown_activity" });
	expect(await readClient(db, started.id, owner(ownerCode))).toMatchObject({
		moves: [{ step: "presented", date: "2026-09-12" }],
	});
});

/** how many activity rows one client carries, superseded and removal rows included */
async function rowsOn(clientId: string) {
	const rows = await db
		.select({ id: activity.id })
		.from(activity)
		.where(eq(activity.clientId, clientId));
	return rows.length;
}

it("gives the agent's own client page the details, the moves it made and the steps left to press", async () => {
	const agentCode = await seedAgent();
	const helper = await seedUm();
	const started = await startClient(db, {
		agentCode,
		alias: "Doc from the gym",
		occupationId: "doctor",
		warmth: "warm",
		referrerAlias: "Kuya Ben",
		scheduledOn: "2026-09-10",
	});
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-09-12",
		helpedBy: helper,
	});

	expect(
		await readMyClientPageAs(db, { agentCode }, started.id, TODAY),
	).toMatchObject({
		id: started.id,
		alias: "Doc from the gym",
		occupation: "doctor",
		occupationId: "doctor",
		warmth: "warm",
		referrerAlias: "Kuya Ben",
		scheduledOn: "2026-09-10",
		status: "presented",
		moves: [
			{
				activityId,
				step: "presented",
				date: "2026-09-12",
				helpedBy: helper,
				correctable: true,
			},
		],
		// what the page offers: the two steps behind the client, and nothing past submitted
		next: ["closed", "submitted"],
	});
});

it("fills the page's own pickers from the unit's lists, and dates a closed month's move uncorrectable", async () => {
	const agentCode = await seedAgent();
	const umCode = await seedUm();
	const started = await startClient(db, { agentCode, alias: "Sir Rey" });
	await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-07-12",
		today: "2026-07-12",
	});

	const page = await readMyClientPageAs(db, { agentCode }, started.id, TODAY);

	expect(page?.moves).toMatchObject([
		{ date: "2026-07-12", correctable: false },
	]);
	expect(page?.occupations).toEqual(
		expect.arrayContaining([{ id: "doctor", name: "doctor" }]),
	);
	// the one a presentation can be made with
	expect(page?.um).toEqual({ agentCode: umCode, name: expect.any(String) });
});

it("offers the um no box on their own client's page, since they cannot be with themselves", async () => {
	const umCode = await seedUm();
	const started = await startClient(db, { agentCode: umCode, alias: "Ninang" });

	expect(
		(await readMyClientPageAs(db, { agentCode: umCode }, started.id, TODAY))
			?.um,
	).toBeNull();
	expect(
		await moveClientAs(
			db,
			{ agentCode: umCode },
			{
				clientId: started.id,
				step: "presented",
				date: TODAY,
				helpedBy: umCode,
			},
			TODAY,
		),
	).toEqual({ ok: false, reason: "not_creditable" });
});

it("gives another agent and the um no page, no alias and no move on the client", async () => {
	const agentCode = await seedAgent();
	const otherCode = await seedAgent();
	const umCode = await seedAgent();
	const started = await startClient(db, { agentCode, alias: "Kapitbahay" });
	const activityId = await pressed({
		agentCode,
		clientId: started.id,
		date: "2026-09-12",
	});
	const um = { agentCode: umCode, role: "um" as const };

	for (const seat of [
		{ agentCode: otherCode },
		{ agentCode: umCode },
		{ agentCode: null },
	]) {
		expect(
			await readMyClientPageAs(db, seat, started.id, TODAY),
		).toBeUndefined();
		expect(
			await moveClientAs(
				db,
				seat,
				{ clientId: started.id, step: "closed", date: TODAY },
				TODAY,
			),
		).toMatchObject({ ok: false });
		expect(
			await updateClientDetailsAs(db, seat, {
				clientId: started.id,
				alias: "Kapitbahay ni Ana",
			}),
		).toMatchObject({ ok: false });
		expect(
			await correctClientMoveAs(
				db,
				seat,
				{ activityId, date: "2026-09-13" },
				TODAY,
			),
		).toMatchObject({ ok: false });
		expect(
			await removeClientMoveAs(db, seat, { activityId }, TODAY),
		).toMatchObject({
			ok: false,
		});
	}

	// the um reads an agent's clients alias-free, and there is no page on which she reads one
	expect(await readClient(db, started.id, um)).toMatchObject({ alias: null });
	expect(
		await readClient(db, started.id, { agentCode: otherCode, role: "agent" }),
	).toBeUndefined();
	// nothing above landed: the client stands as their own agent logged them
	expect(
		await readMyClientPageAs(db, { agentCode }, started.id, TODAY),
	).toMatchObject({
		alias: "Kapitbahay",
		status: "presented",
		moves: [{ activityId, date: "2026-09-12" }],
	});
});
