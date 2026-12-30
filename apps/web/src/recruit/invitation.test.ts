import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, joinLink, recruit, user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { unit } from "@/unit";
import { readInvitation } from "./invitation.server";
import { ensureJoinLink } from "./join-link.server";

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
const CLOSED = "71000002";
const DEPARTED = "71000004";
const TODAY = "2026-09-24";

beforeEach(async () => {
	await db.batch([
		db.delete(recruit),
		db.delete(user),
		db.delete(joinLink),
		db.delete(agent),
	]);
	await db.insert(agent).values([
		{ agentCode: DIVINA, name: "ESPINO, DIVINA GRACE" },
		{ agentCode: CLOSED, name: "LIM, BEN" },
		{ agentCode: DEPARTED, name: "SANTOS, RIA", terminationDate: "2026-09-23" },
	]);
	await db.insert(user).values([
		{
			id: `seat-${DIVINA}`,
			name: "Divina Grace Espino",
			email: "divina@example.test",
			mobile: "09171234567",
			role: "agent",
			status: "active",
			agentCode: DIVINA,
		},
		{
			id: `seat-${CLOSED}`,
			name: "Ben Lim",
			email: "ben@example.test",
			role: "agent",
			status: "closed",
			agentCode: CLOSED,
		},
		{
			id: `seat-${DEPARTED}`,
			name: "Ria Santos",
			email: "ria@example.test",
			role: "agent",
			status: "active",
			agentCode: DEPARTED,
		},
	]);
});

/** the token on the seat's join link, as its Recruits page would have made it */
const linkOf = (agentCode: string) => ensureJoinLink(db, agentCode, TODAY);

it("names the agent whose link it is and the unit, and nothing else about them", async () => {
	expect(await readInvitation(db, await linkOf(DIVINA), TODAY)).toEqual({
		inviterName: "Divina Grace Espino",
		unitName: unit.name,
	});
});

it("invites to nothing from a closed seat's link", async () => {
	expect(await readInvitation(db, await linkOf(CLOSED), TODAY)).toBeNull();
});

it("invites to nothing from the link of an agent whose termination date has passed, though their seat is still open", async () => {
	expect(await readInvitation(db, await linkOf(DEPARTED), TODAY)).toBeNull();
});

it("invites to nothing from a token no seat holds", async () => {
	await linkOf(DIVINA);

	expect(await readInvitation(db, "q7Vd3kXw9fT2mLpA0bZrYs", TODAY)).toBeNull();
});

it("invites to nothing from a live agent's code in the token's place", async () => {
	await linkOf(DIVINA);

	expect(await readInvitation(db, DIVINA, TODAY)).toBeNull();
});
