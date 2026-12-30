import { describe, expect, it } from "vitest";
import type { CatalogueActivity } from "@/activity/catalogue.server";
import {
	capReach,
	clientChips,
	dialsForm,
	firstDaysChip,
	minApiText,
	openingPoints,
	posterLine,
	rowTakes,
	ruleChips,
} from "./rows";

const booth: CatalogueActivity = {
	id: "booth",
	name: "Booth",
	recordedBy: "unit",
	defaultPoints: 7,
	axes: [
		{
			axis: null,
			variants: [
				{ id: "booth-table-top", name: "table top", defaultPoints: 20 },
				{ id: "booth-sales", name: "sales booth", defaultPoints: null },
			],
		},
	],
};

const clientServicing: CatalogueActivity = {
	id: "client-servicing",
	name: "Client servicing",
	recordedBy: "agent",
	defaultPoints: 10,
	axes: [],
};

const practice: CatalogueActivity = {
	id: "practice",
	name: "Practice meeting",
	recordedBy: "agent",
	defaultPoints: null,
	axes: [
		{
			axis: null,
			variants: [{ id: "with-um", name: "with the UM", defaultPoints: null }],
		},
	],
};

describe("openingPoints", () => {
	it("prices a variant from its own default over its activity's", () => {
		expect(openingPoints(booth, ["booth-table-top"])).toBe(20);
	});

	it("falls back to the activity where the variant carries no price", () => {
		expect(openingPoints(booth, ["booth-sales"])).toBe(7);
		expect(openingPoints(booth, [])).toBe(7);
	});

	it("prices an activity with no variant at all, as Client servicing is", () => {
		expect(openingPoints(clientServicing, [])).toBe(10);
	});

	it("keeps an unpriced base null rather than 0", () => {
		expect(openingPoints(practice, [])).toBeNull();
		expect(openingPoints(practice, ["with-um"])).toBeNull();
	});
});

describe("dialsForm", () => {
	it("reads an empty optional box as no such dial", () => {
		expect(
			dialsForm.parse({
				pointsEach: "3",
				forEveryN: "",
				dailyCap: " ",
				totalCap: "",
			}),
		).toEqual({
			pointsEach: 3,
			forEveryN: null,
			dailyCap: null,
			totalCap: null,
		});
	});

	it("refuses an empty points box and a 0 alike", () => {
		for (const pointsEach of ["", "0", "1.5", "ten"]) {
			const read = dialsForm.safeParse({
				pointsEach,
				forEveryN: "",
				dailyCap: "",
				totalCap: "",
			});
			expect(read.success, pointsEach).toBe(false);
		}
	});
});

describe("capReach", () => {
	it("says a points cap in the activities it pays for", () => {
		expect(capReach({ cap: "6", pointsEach: "3", forEveryN: "" }, "day")).toBe(
			"Up to 2 a day.",
		);
		// running man's approach line: 10 per 25, capped at 10 a day
		expect(
			capReach({ cap: "10", pointsEach: "10", forEveryN: "25" }, "day"),
		).toBe("Up to 25 a day.");
		expect(
			capReach({ cap: "100", pointsEach: "10", forEveryN: "" }, "all"),
		).toBe("Up to 10 in all.");
	});

	it("says so when a cap falls between payouts", () => {
		expect(capReach({ cap: "7", pointsEach: "3", forEveryN: "" }, "day")).toBe(
			"Up to 2 a day, and part of the next.",
		);
		expect(capReach({ cap: "2", pointsEach: "3", forEveryN: "" }, "day")).toBe(
			"Pays part of the first one a day.",
		);
	});

	it("says nothing until the boxes it reads hold whole numbers", () => {
		expect(capReach({ cap: "", pointsEach: "3", forEveryN: "" }, "day")).toBe(
			null,
		);
		expect(capReach({ cap: "6", pointsEach: "", forEveryN: "" }, "day")).toBe(
			null,
		);
	});
});

describe("posterLine", () => {
	const line = (over: Partial<Parameters<typeof posterLine>[0]>) =>
		posterLine({
			name: "FB post",
			pointsEach: "3",
			forEveryN: "",
			dailyCap: "",
			totalCap: "",
			...over,
		});

	it("reads a row the way the poster prints it", () => {
		expect(line({ dailyCap: "6" })).toBe(
			"3 pts every FB post (max 6 pts a day)",
		);
		expect(
			line({
				name: "selling approaches",
				pointsEach: "10",
				forEveryN: "25",
				totalCap: "10",
			}),
		).toBe("10 pts every 25 selling approaches (max 10 pts)");
		expect(line({ forEveryN: "1" })).toBe("3 pts every FB post");
		expect(line({ pointsEach: "1", dailyCap: "1", totalCap: "1000" })).toBe(
			"1 pt every FB post (max 1 pt a day, 1,000 pts in total)",
		);
	});

	it("reads nothing until the points are a whole number above 0", () => {
		for (const pointsEach of ["", "0", "2.5", "x"])
			expect(line({ pointsEach })).toBeNull();
		expect(line({ forEveryN: "0" })).toBeNull();
	});

	it("reads a cap it cannot use as no cap", () => {
		expect(line({ dailyCap: "0", totalCap: "x" })).toBe("3 pts every FB post");
	});
});

describe("rowTakes", () => {
	it("sums each row over the members", () => {
		const takes = rowTakes({
			challengeId: "c",
			members: [
				{
					agentCode: "1",
					total: 23,
					rows: [
						{ rowId: "a", count: 50, points: 20 },
						{ rowId: "b", count: 1, points: 3 },
					],
				},
				{
					agentCode: "2",
					total: 10,
					rows: [
						{ rowId: "a", count: 25, points: 10 },
						{ rowId: "b", count: 0, points: 0 },
					],
				},
			],
		});
		expect(takes.get("a")).toEqual({ rowId: "a", count: 75, points: 30 });
		expect(takes.get("b")).toEqual({ rowId: "b", count: 1, points: 3 });
	});
});

describe("openingPoints across axes", () => {
	const post: CatalogueActivity = {
		id: "post",
		name: "Post",
		recordedBy: "agent",
		defaultPoints: 3,
		axes: [
			{
				axis: "where",
				variants: [{ id: "fb-wall", name: "FB wall", defaultPoints: null }],
			},
			{
				axis: "what for",
				variants: [{ id: "branding", name: "branding", defaultPoints: 5 }],
			},
		],
	};

	it("takes the first variant named with a price of its own over the activity's", () => {
		expect(openingPoints(post, ["fb-wall", "branding"])).toBe(5);
		expect(openingPoints(post, ["fb-wall"])).toBe(3);
	});
});

describe("minApiText", () => {
	const read = (typed: string) => minApiText.safeParse(typed);

	it("reads pesos as the centavos the rule stores, exactly", () => {
		for (const typed of ["36000", "36,000", "₱36,000", " ₱ 36,000 "])
			expect(read(typed)).toMatchObject({ success: true, data: 3_600_000 });
		expect(read("36000.5")).toMatchObject({ success: true, data: 3_600_050 });
		expect(read("36000.05")).toMatchObject({ success: true, data: 3_600_005 });
	});

	it("reads an empty box as no floor", () => {
		expect(read("")).toMatchObject({ success: true, data: null });
	});

	it("refuses what is not an amount above 0, with the one instruction", () => {
		for (const typed of ["0", "36k", "-5", "1.234", "1e5"]) {
			const result = read(typed);
			expect(result.success).toBe(false);
			expect(result.error?.issues[0]?.message).toBe(
				"Enter the API in pesos, above 0",
			);
		}
	});
});

describe("ruleChips", () => {
	it("says nothing for a row with no rule", () => {
		expect(ruleChips({ countDays: false, minApi: null }, null)).toEqual([]);
	});

	it("names the days counted and the floor", () => {
		expect(ruleChips({ countDays: true, minApi: 3_600_000 }, 5)).toEqual([
			"on 5 different days",
			"API ≥ ₱36,000 per case",
		]);
	});

	it("reads counted days with no batch as once a day", () => {
		expect(ruleChips({ countDays: true, minApi: null }, null)).toEqual([
			"once a day",
		]);
		expect(ruleChips({ countDays: true, minApi: null }, 1)).toEqual([
			"once a day",
		]);
	});

	it("keeps a centavo the um typed", () => {
		expect(ruleChips({ countDays: false, minApi: 3_600_050 }, null)).toEqual([
			"API ≥ ₱36,000.50 per case",
		]);
	});
});

describe("firstDaysChip", () => {
	it("counts the days from coded, one of them read as a day", () => {
		expect(firstDaysChip(30)).toBe("first 30 days from coded");
		expect(firstDaysChip(1)).toBe("first day from coded");
	});
});

describe("clientChips", () => {
	const list = [{ id: "doctor", name: "Doctor" }];
	const none = {
		occupationId: null,
		reachedStep: null,
		neverStep: null,
		idleDays: null,
	};

	it("draws nothing for a row on any client", () => {
		expect(clientChips(null, list)).toEqual([]);
	});

	it("reads how far they got and what never happened as one chip, or either alone", () => {
		expect(
			clientChips(
				{ ...none, reachedStep: "closed", neverStep: "submitted" },
				list,
			),
		).toEqual(["closed, never submitted"]);
		expect(clientChips({ ...none, reachedStep: "presented" }, list)).toEqual([
			"already presented",
		]);
		expect(clientChips({ ...none, neverStep: "closed" }, list)).toEqual([
			"never closed",
		]);
	});

	it("names the occupation as the list spells it, and the quiet days", () => {
		expect(
			clientChips({ ...none, occupationId: "doctor", idleDays: 30 }, list),
		).toEqual(["Doctor", "quiet 30+ days"]);
	});
});
