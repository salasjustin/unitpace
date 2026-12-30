import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { agent, joinLink } from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import { startD1 } from "@/testing/d1";
import { ensureJoinLink, newJoinToken } from "./join-link.server";

describe("newJoinToken", () => {
	it("is a url-safe string of at least 128 bits, and never the same twice", () => {
		const first = newJoinToken();
		const second = newJoinToken();

		// 128 bits in base64url is 22 characters, with no padding and nothing a path must escape
		expect(first).toMatch(/^[A-Za-z0-9_-]{22,}$/);
		expect(encodeURIComponent(first)).toBe(first);
		expect(second).not.toBe(first);
	});
});

describe("ensureJoinLink", () => {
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
	const DIVINA = "71000001";
	const BEN = "71000003";

	beforeEach(async () => {
		await db.batch([db.delete(joinLink), db.delete(agent)]);
		await db.insert(agent).values([{ agentCode: DIVINA }, { agentCode: BEN }]);
	});

	it("gives an agent a token the first time and the same one every time after", async () => {
		const first = await ensureJoinLink(db, DIVINA, TODAY);
		const again = await ensureJoinLink(db, DIVINA, "2026-09-25");

		expect(first).toMatch(/^[A-Za-z0-9_-]{22,}$/);
		expect(again).toBe(first);
		expect(await db.select().from(joinLink)).toEqual([
			{ agentCode: DIVINA, token: first, createdOn: TODAY },
		]);
	});

	it("gives a second agent a token of their own", async () => {
		const divina = await ensureJoinLink(db, DIVINA, TODAY);
		const ben = await ensureJoinLink(db, BEN, TODAY);

		expect(ben).not.toBe(divina);
	});

	it("settles two first calls at once on the one stored token", async () => {
		const [one, other] = await Promise.all([
			ensureJoinLink(db, DIVINA, TODAY),
			ensureJoinLink(db, DIVINA, TODAY),
		]);

		expect(other).toBe(one);
		expect(await db.select().from(joinLink)).toHaveLength(1);
	});

	it("refuses a token another agent already holds", async () => {
		const divina = await ensureJoinLink(db, DIVINA, TODAY);

		await expect(
			db
				.insert(joinLink)
				.values({ agentCode: BEN, token: divina, createdOn: TODAY }),
		).rejects.toSatisfy(isUniqueViolation);
	});
});
