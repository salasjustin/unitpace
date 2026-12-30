import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { journeyItemRoute, type SeatRole } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import {
	addJourneyItem,
	moveJourneyItem,
	readJourney,
	renameJourneyItem,
	reorderJourneyItems,
} from "./journey.server";

/**
 * one d1 for the file, migrations and nothing else, and nothing wipes between tests: the read's run
 * first against the board's 25 seeded items, and each later test picks items the ones before it left
 * alone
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

/** the admin composes unless a test says otherwise */
const asAdmin = { actor: "admin" } as const;

const itemsOf = async (group: string) =>
	(await readJourney(db)).find((one) => one.id === group)?.items ?? [];

describe("readJourney", () => {
	it("gives the eight groups in the funnel's order, each named as the funnel names it", async () => {
		const journey = await readJourney(db);

		expect(journey.map((group) => [group.id, group.name])).toEqual([
			["career-preview", "Career preview"],
			["application", "Application"],
			["exam", "Exam"],
			["mtm-debriefing", "MTM debriefing"],
			["btc", "BTC"],
			["licensing", "Licensing"],
			["rop-1", "ROP 1"],
			["coding", "Coding"],
		]);
	});

	it("lists the 25 seeded items in each group's own order, with kind, note and routes", async () => {
		const journey = await readJourney(db);

		expect(journey.flatMap((group) => group.items)).toHaveLength(25);
		expect(
			journey.find((group) => group.id === "exam")?.items.slice(3, 6),
		).toEqual([
			{
				id: "exam-form-0930-photo-signature",
				name: "Photo and e-signature on Form 0930",
				kind: "tick",
				note: "IIAP routes",
				routes: ["iiap-online-trad", "iiap-offsite-trad"],
			},
			{
				id: "exam-photo",
				name: "1x1 or passport photo",
				kind: "tick",
				note: "white background on IIAP routes, red on IC routes",
				routes: [],
			},
			{
				id: "exam-pru-review-certificate",
				name: "PRU Review certificate",
				kind: "tick",
				note: "IIAP routes",
				routes: ["iiap-online-trad", "iiap-offsite-trad"],
			},
		]);
		expect(journey.find((group) => group.id === "coding")?.items).toEqual([
			{
				id: "coding-date-coded",
				name: "Date coded",
				kind: "coded-on",
				note: "from the Agent List import",
				routes: [],
			},
			{
				id: "coding-agent-code",
				name: "Agent code",
				kind: "agent-code",
				note: "typed by the admin",
				routes: [],
			},
		]);
	});

	it("lists an item's routes in the four routes' own order, however they were written", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "exam",
			name: "Exam permit",
			kind: "tick",
		});
		if (!added.ok) throw new Error(added.reason);
		await db.insert(journeyItemRoute).values([
			{ itemId: added.id, route: "ic-offsite" },
			{ itemId: added.id, route: "iiap-online-trad" },
			{ itemId: added.id, route: "ic-online" },
		]);

		expect((await itemsOf("exam")).at(-1)?.routes).toEqual([
			"iiap-online-trad",
			"ic-online",
			"ic-offsite",
		]);
	});
});

describe("addJourneyItem", () => {
	it("appends the item at the end of its group", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "btc",
			name: "BTC attendance",
			kind: "dated",
		});
		if (!added.ok) throw new Error(added.reason);

		expect(await itemsOf("btc")).toEqual([
			expect.objectContaining({ id: "btc-paid", name: "Paid" }),
			{
				id: added.id,
				name: "BTC attendance",
				kind: "dated",
				note: null,
				routes: [],
			},
		]);
	});

	it("refuses a name the group holds in any capitals, naming the item holding it", async () => {
		await expect(
			addJourneyItem(db, {
				...asAdmin,
				group: "exam",
				name: "RESULTS",
				kind: "tick",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: "exam-results", name: "Results" },
		});
		expect(
			(await itemsOf("exam")).filter((item) => item.name === "RESULTS"),
		).toEqual([]);
	});

	it("keeps the note it is given", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "exam",
			name: "Exam schedule",
			kind: "dated",
			note: "IC routes",
		});
		if (!added.ok) throw new Error(added.reason);

		expect((await itemsOf("exam")).at(-1)).toEqual(
			expect.objectContaining({ id: added.id, note: "IC routes" }),
		);
	});

	it("takes a name another group already holds", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "rop-1",
			name: "Paid",
			kind: "tick",
		});

		expect(added.ok).toBe(true);
	});

	it("lands one item when the same add arrives three times at once", async () => {
		const add = () =>
			addJourneyItem(db, {
				...asAdmin,
				group: "licensing",
				name: "Licence released",
				kind: "dated",
			});

		const outcomes = await Promise.all([add(), add(), add()]);

		expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
		expect((await itemsOf("licensing")).map((item) => item.name)).toEqual([
			"Paid",
			"Licence released",
		]);
	});
});

describe("renameJourneyItem", () => {
	it("renames the item under the id it already had", async () => {
		const renamed = await renameJourneyItem(db, {
			...asAdmin,
			itemId: "application-sss",
			name: "Proof of SSS number",
			note: null,
		});

		expect(renamed).toEqual({ ok: true });
		expect((await itemsOf("application")).at(-1)).toEqual(
			expect.objectContaining({
				id: "application-sss",
				name: "Proof of SSS number",
			}),
		);
	});

	it("sets the note beside the name", async () => {
		await expect(
			renameJourneyItem(db, {
				...asAdmin,
				itemId: "application-valid-id",
				name: "Proof of valid ID",
				note: "two, one with a photo",
			}),
		).resolves.toEqual({ ok: true });
		expect(
			(await itemsOf("application")).find(
				(item) => item.id === "application-valid-id",
			),
		).toEqual(
			expect.objectContaining({
				name: "Proof of valid ID",
				note: "two, one with a photo",
			}),
		);
	});

	it("clears the note on null", async () => {
		await renameJourneyItem(db, {
			...asAdmin,
			itemId: "exam-iiap-registration-file",
			name: "IIAP registration file",
			note: null,
		});

		expect(
			(await itemsOf("exam")).find(
				(item) => item.id === "exam-iiap-registration-file",
			)?.note,
		).toBeNull();
	});

	it("takes the item's own name in new capitals", async () => {
		await expect(
			renameJourneyItem(db, {
				...asAdmin,
				itemId: "application-tin",
				name: "PROOF OF TIN",
				note: null,
			}),
		).resolves.toEqual({ ok: true });
	});

	it("refuses a name another item in the group holds, naming it", async () => {
		await expect(
			renameJourneyItem(db, {
				...asAdmin,
				itemId: "mtm-debriefing-attended",
				name: "paid",
				note: null,
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: "mtm-debriefing-paid", name: "Paid" },
		});
	});

	it("refuses the two coding items, naming the one asked for", async () => {
		const outcomes = await Promise.all(
			["coding-date-coded", "coding-agent-code"].map((itemId) =>
				renameJourneyItem(db, {
					...asAdmin,
					itemId,
					name: "Coded",
					note: null,
				}),
			),
		);

		expect(outcomes).toEqual([
			{
				ok: false,
				reason: "fixed_item",
				item: { id: "coding-date-coded", name: "Date coded" },
			},
			{
				ok: false,
				reason: "fixed_item",
				item: { id: "coding-agent-code", name: "Agent code" },
			},
		]);
	});

	it("refuses an id no item holds", async () => {
		await expect(
			renameJourneyItem(db, {
				...asAdmin,
				itemId: "exam",
				name: "Board exam",
				note: null,
			}),
		).resolves.toEqual({ ok: false, reason: "unknown_item" });
	});
});

describe("moveJourneyItem", () => {
	it("moves the item under its own id to the end of the other group", async () => {
		const moved = await moveJourneyItem(db, {
			...asAdmin,
			itemId: "exam-official-receipt",
			toGroup: "mtm-debriefing",
		});

		expect(moved).toEqual({ ok: true });
		expect((await itemsOf("mtm-debriefing")).map((item) => item.id)).toEqual([
			"mtm-debriefing-paid",
			"mtm-debriefing-attended",
			"exam-official-receipt",
		]);
		expect((await itemsOf("exam")).map((item) => item.id)).not.toContain(
			"exam-official-receipt",
		);
	});

	it("carries a payment like any other item", async () => {
		await expect(
			moveJourneyItem(db, {
				...asAdmin,
				itemId: "exam-fee",
				toGroup: "application",
			}),
		).resolves.toEqual({ ok: true });
		expect((await itemsOf("application")).at(-1)?.id).toBe("exam-fee");
	});

	it("leaves an item moved into its own group where it stands", async () => {
		const before = (await itemsOf("application")).map((item) => item.id);

		await expect(
			moveJourneyItem(db, {
				...asAdmin,
				itemId: "application-valid-id",
				toGroup: "application",
			}),
		).resolves.toEqual({ ok: true });
		expect((await itemsOf("application")).map((item) => item.id)).toEqual(
			before,
		);
	});

	it("refuses a group already holding the name, naming the item there", async () => {
		await expect(
			moveJourneyItem(db, {
				...asAdmin,
				itemId: "btc-paid",
				toGroup: "licensing",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "duplicate_name",
			held: { id: "licensing-paid", name: "Paid" },
		});
		expect((await itemsOf("btc")).map((item) => item.id)).toContain("btc-paid");
	});

	it("refuses to move a coding item out of coding", async () => {
		await expect(
			moveJourneyItem(db, {
				...asAdmin,
				itemId: "coding-agent-code",
				toGroup: "licensing",
			}),
		).resolves.toEqual({
			ok: false,
			reason: "fixed_item",
			item: { id: "coding-agent-code", name: "Agent code" },
		});
	});

	it("refuses an id no item holds", async () => {
		await expect(
			moveJourneyItem(db, { ...asAdmin, itemId: "gone", toGroup: "btc" }),
		).resolves.toEqual({ ok: false, reason: "unknown_item" });
	});
});

describe("reorderJourneyItems", () => {
	it("puts the group's items in the order given, each under its own id", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "rop-1",
			name: "ILT 3",
			kind: "dated",
		});
		if (!added.ok) throw new Error(added.reason);
		const before = await itemsOf("rop-1");

		const reordered = await reorderJourneyItems(db, {
			...asAdmin,
			group: "rop-1",
			orderedIds: before.map((item) => item.id).reverse(),
		});

		expect(reordered).toEqual({ ok: true });
		expect(await itemsOf("rop-1")).toEqual([...before].reverse());
	});

	it("refuses an order that leaves out, repeats or borrows an item, naming the group's own", async () => {
		const held = (await itemsOf("rop-1")).map((item) => item.id);

		for (const orderedIds of [
			held.slice(1),
			[...held, ...held.slice(0, 1)],
			[...held.slice(1), "btc-paid"],
		]) {
			await expect(
				reorderJourneyItems(db, { ...asAdmin, group: "rop-1", orderedIds }),
			).resolves.toEqual({ ok: false, reason: "wrong_items", held });
		}
		expect((await itemsOf("rop-1")).map((item) => item.id)).toEqual(held);
	});

	it("refuses an order that shifts a coding item from its place", async () => {
		const added = await addJourneyItem(db, {
			...asAdmin,
			group: "coding",
			name: "Welcome call",
			kind: "tick",
		});
		if (!added.ok) throw new Error(added.reason);

		await expect(
			reorderJourneyItems(db, {
				...asAdmin,
				group: "coding",
				orderedIds: [added.id, "coding-date-coded", "coding-agent-code"],
			}),
		).resolves.toEqual({
			ok: false,
			reason: "fixed_item",
			item: { id: "coding-date-coded", name: "Date coded" },
		});
		expect((await itemsOf("coding")).map((item) => item.id)).toEqual([
			"coding-date-coded",
			"coding-agent-code",
			added.id,
		]);
	});
});

describe("the seat rule", () => {
	/** each write aimed at an item this seat added for itself, so the seat is all that can refuse */
	const everyWrite = async (actor: SeatRole) => {
		const own = await addJourneyItem(db, {
			actor: "admin",
			group: "career-preview",
			name: `Composed for ${actor}`,
			kind: "tick",
		});
		if (!own.ok) throw new Error(own.reason);
		const outcomes = [];
		for (const write of [
			() =>
				addJourneyItem(db, {
					actor,
					group: "career-preview",
					name: `Added by ${actor}`,
					kind: "tick",
				}),
			() =>
				renameJourneyItem(db, {
					actor,
					itemId: own.id,
					name: `Renamed by ${actor}`,
					note: null,
				}),
			async () =>
				reorderJourneyItems(db, {
					actor,
					group: "career-preview",
					orderedIds: (await itemsOf("career-preview")).map((item) => item.id),
				}),
			() => moveJourneyItem(db, { actor, itemId: own.id, toGroup: "btc" }),
		]) {
			outcomes.push(await write());
		}
		return outcomes;
	};

	it("refuses an agent every write, endpoint or no endpoint", async () => {
		await expect(everyWrite("agent")).resolves.toEqual(
			Array.from({ length: 4 }, () => ({ ok: false, reason: "agent_seat" })),
		);
	});

	it("refuses the admin and the um none of them", async () => {
		for (const actor of ["admin", "um"] as const) {
			await expect(everyWrite(actor)).resolves.toEqual(
				Array.from({ length: 4 }, () => expect.objectContaining({ ok: true })),
			);
		}
	});
});
