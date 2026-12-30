import { describe, expect, it } from "vitest";
import {
	addChallengeMemberInput,
	addChallengeRowInput,
	addOnTheSpotRowInput,
	createChallengeFromInput,
	createChallengeGroupInput,
	createChallengeInput,
	editChallengeRowInput,
	rescheduleChallengeInput,
	setChallengeFirstDaysInput,
	setChallengeGoalInput,
	setChallengePrizeInput,
	setChallengeRowGroupInput,
} from "./challenge-inputs";

describe("createChallengeInput", () => {
	it("refuses an end before the start, against the end date's field", () => {
		const parsed = createChallengeInput.safeParse({
			title: "April Running Man",
			startDate: "2026-04-30",
			endDate: "2026-04-01",
		});

		expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([
			["endDate"],
		]);
	});

	it("takes a one-day challenge, the end on the start", () => {
		expect(
			createChallengeInput.safeParse({
				title: "Saturday blitz",
				startDate: "2026-04-04",
				endDate: "2026-04-04",
			}).success,
		).toBe(true);
	});
});

const CHALLENGE_ID = "0b6f5a8e-3c1d-4e2f-9a7b-1c2d3e4f5a6b";

describe("rescheduleChallengeInput", () => {
	it("refuses an end before the start, as the create does", () => {
		expect(
			rescheduleChallengeInput.safeParse({
				challengeId: CHALLENGE_ID,
				startDate: "2026-05-02",
				endDate: "2026-05-01",
			}).success,
		).toBe(false);
	});
});

describe("addChallengeRowInput", () => {
	const dials = { pointsEach: 3, forEveryN: null, dailyCap: 6, totalCap: null };

	it("keeps a cleared dial null rather than 0", () => {
		expect(
			addChallengeRowInput.parse({
				challengeId: CHALLENGE_ID,
				base: { activityTypeId: "post", variantIds: ["post-where-fb-wall"] },
				...dials,
			}),
		).toEqual({
			challengeId: CHALLENGE_ID,
			base: { activityTypeId: "post", variantIds: ["post-where-fb-wall"] },
			...dials,
		});
	});

	it("takes several variants on an activity, and refuses the single variant field", () => {
		const base = (activityBase: object) =>
			addChallengeRowInput.safeParse({
				challengeId: CHALLENGE_ID,
				base: activityBase,
				...dials,
			}).success;

		expect(
			base({
				activityTypeId: "post",
				variantIds: ["post-where-fb-wall", "post-for-branding"],
			}),
		).toBe(true);
		expect(base({ activityTypeId: "post", variantIds: [] })).toBe(true);
		expect(
			base({ activityTypeId: "post", variantId: "post-where-fb-wall" }),
		).toBe(false);
	});

	it("takes a rule of count days and an api floor in whole centavos", () => {
		const rule = (over: object) =>
			addChallengeRowInput.safeParse({
				challengeId: CHALLENGE_ID,
				base: { funnelStep: "issued" },
				...dials,
				rule: { countDays: false, minApi: null, ...over },
			}).success;

		expect(rule({ countDays: true })).toBe(true);
		expect(rule({ minApi: 3_600_000 })).toBe(true);
		expect(rule({ minApi: 0 })).toBe(false);
		expect(rule({ minApi: 3_600_000.5 })).toBe(false);
		expect(rule({ countDays: "true" })).toBe(false);
	});

	it("takes issued as a base, and refuses a purpose tag, which only narrows an approach", () => {
		const row = (funnelStep: string) =>
			addChallengeRowInput.safeParse({
				challengeId: CHALLENGE_ID,
				base: { funnelStep },
				...dials,
			}).success;

		expect(row("issued")).toBe(true);
		expect(row("career-preview")).toBe(true);
		expect(row("hire")).toBe(false);
	});

	it("refuses a base naming both a step and an activity", () => {
		expect(
			addChallengeRowInput.safeParse({
				challengeId: CHALLENGE_ID,
				base: { funnelStep: "approached", activityTypeId: "booth" },
				...dials,
			}).success,
		).toBe(false);
	});

	it("refuses an unpriced row, and a zero for every n the scorer would divide by", () => {
		const row = (over: object) =>
			addChallengeRowInput.safeParse({
				challengeId: CHALLENGE_ID,
				base: { funnelStep: "approached" },
				...dials,
				...over,
			}).success;

		expect(row({ pointsEach: null })).toBe(false);
		expect(row({ pointsEach: 0 })).toBe(false);
		expect(row({ forEveryN: 0 })).toBe(false);
		expect(row({ pointsEach: 2.5 })).toBe(false);
	});
});

describe("a row's client conditions", () => {
	const row = {
		challengeId: CHALLENGE_ID,
		base: { funnelStep: "submitted" },
		pointsEach: 30,
		forEveryN: null,
		dailyCap: null,
		totalCap: null,
	};
	const doctors = {
		occupationId: "doctor",
		reachedStep: "presented",
		neverStep: "closed",
		idleDays: 60,
	};
	const idleFor = (idleDays: unknown) =>
		addChallengeRowInput.safeParse({
			...row,
			client: { ...doctors, idleDays },
		}).success;

	it("takes an occupation, the step got as far as, the one never reached and the idle days", () => {
		expect(addChallengeRowInput.parse({ ...row, client: doctors })).toEqual({
			...row,
			client: doctors,
		});
	});

	it("takes idle days of 1 to 3650, and refuses none, more, or a part day", () => {
		expect([1, 3650].map(idleFor)).toEqual([true, true]);
		expect([0, 3651, 1.5].map(idleFor)).toEqual([false, false, false]);
	});

	it("refuses an approach as a step, which carries no client", () => {
		expect(
			addChallengeRowInput.safeParse({
				...row,
				client: { ...doctors, reachedStep: "approached" },
			}).success,
		).toBe(false);
	});

	it("refuses a never step at or before the step got as far as, against the never field", () => {
		const parsed = addChallengeRowInput.safeParse({
			...row,
			client: { ...doctors, reachedStep: "closed", neverStep: "closed" },
		});

		expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([
			["client", "neverStep"],
		]);
	});

	it("takes an edit with the conditions, null for none, or without them to keep the row's own", () => {
		const edit = {
			rowId: "0b8c5d7e-1f2a-4b3c-8d4e-5f6a7b8c9d0e",
			pointsEach: 30,
			forEveryN: null,
			dailyCap: null,
			totalCap: null,
			variantIds: [],
			rule: { countDays: false, minApi: null },
		};

		expect(
			[doctors, null, undefined].map(
				(client) =>
					editChallengeRowInput.safeParse({ ...edit, client }).success,
			),
		).toEqual([true, true, true]);
	});
});

describe("setChallengeGoalInput", () => {
	const goal = (value: unknown) =>
		setChallengeGoalInput.safeParse({ challengeId: CHALLENGE_ID, goal: value })
			.success;

	it("takes a goal as its points, or none at all", () => {
		expect(goal({ points: 300 })).toBe(true);
		expect(goal(null)).toBe(true);
	});

	it("keeps no word of whose total it is: every goal is each member's own", () => {
		expect(
			setChallengeGoalInput.parse({
				challengeId: CHALLENGE_ID,
				goal: { points: 300, scope: "team" },
			}).goal,
		).toEqual({ points: 300 });
	});

	it("refuses a goal with no points, and no goal key at all", () => {
		expect(goal({})).toBe(false);
		expect(goal({ points: null })).toBe(false);
		expect(
			setChallengeGoalInput.safeParse({ challengeId: CHALLENGE_ID }).success,
		).toBe(false);
	});

	it("refuses a goal met before the challenge starts, and a part point", () => {
		expect(goal({ points: 0 })).toBe(false);
		expect(goal({ points: 2.5 })).toBe(false);
	});
});

describe("setChallengePrizeInput", () => {
	const prize = (value: unknown) =>
		setChallengePrizeInput.safeParse({
			challengeId: CHALLENGE_ID,
			prize: value,
		});

	it("keeps the um's words, trimmed", () => {
		expect(prize("  Dinner for the top three ").data?.prize).toBe(
			"Dinner for the top three",
		);
	});

	it("reads a cleared line as no prize rather than a blank one", () => {
		expect(prize("   ").data?.prize).toBeNull();
		expect(prize(null).data?.prize).toBeNull();
	});

	it("refuses a line past the cap, and a figure sent as a number", () => {
		expect(prize("x".repeat(121)).success).toBe(false);
		expect(prize("x".repeat(120)).success).toBe(true);
		expect(prize(500).success).toBe(false);
	});
});

describe("createChallengeGroupInput", () => {
	const name = (value: unknown) =>
		createChallengeGroupInput.safeParse({
			challengeId: CHALLENGE_ID,
			name: value,
		});

	it("keeps a heading as typed, trimmed, and refuses a blank or overlong one", () => {
		expect(name("  Knowledge ").data?.name).toBe("Knowledge");
		expect(name("   ").success).toBe(false);
		expect(name("x".repeat(61)).success).toBe(false);
	});
});

describe("setChallengeRowGroupInput", () => {
	const ROW_ID = "5d1c7e2a-8b3f-4a6d-9e0c-2f4b6a8c0e1d";

	it("takes a group the create minted, or null for none, and never a name", () => {
		const group = (groupId: unknown) =>
			setChallengeRowGroupInput.safeParse({ rowId: ROW_ID, groupId }).success;

		expect(group(CHALLENGE_ID)).toBe(true);
		expect(group(null)).toBe(true);
		expect(group("Knowledge")).toBe(false);
		expect(setChallengeRowGroupInput.safeParse({ rowId: ROW_ID }).success).toBe(
			false,
		);
	});
});

describe("addOnTheSpotRowInput", () => {
	const draft = {
		challengeId: CHALLENGE_ID,
		activity: {
			categoryId: "advertisement",
			name: " Kapihan ",
			recordedBy: "agent",
		},
		pointsEach: 5,
		forEveryN: null,
		dailyCap: null,
		totalCap: null,
	};

	it("takes the activity as the catalogue's create does, beside the row's dials", () => {
		expect(addOnTheSpotRowInput.parse(draft).activity).toEqual({
			categoryId: "advertisement",
			name: "Kapihan",
			recordedBy: "agent",
		});
	});

	it("refuses an unpriced row, and an activity no one logs", () => {
		expect(
			addOnTheSpotRowInput.safeParse({ ...draft, pointsEach: null }).success,
		).toBe(false);
		expect(
			addOnTheSpotRowInput.safeParse({
				...draft,
				activity: { ...draft.activity, recordedBy: "import" },
			}).success,
		).toBe(false);
	});
});

describe("editChallengeRowInput", () => {
	const row = {
		rowId: "0b8c5d7e-1f2a-4b3c-8d4e-5f6a7b8c9d0e",
		pointsEach: 3,
		forEveryN: null,
		dailyCap: null,
		totalCap: null,
	};
	const rule = { countDays: false, minApi: null };

	it("needs the variants and the rule with the dials, so a dropped key never reads as a clear", () => {
		expect(
			editChallengeRowInput.safeParse({ ...row, variantIds: [], rule }).success,
		).toBe(true);
		expect(editChallengeRowInput.safeParse({ ...row, rule }).success).toBe(
			false,
		);
		expect(
			editChallengeRowInput.safeParse({ ...row, variantIds: [] }).success,
		).toBe(false);
	});
});

describe("setChallengeFirstDaysInput", () => {
	const days = (value: unknown) =>
		setChallengeFirstDaysInput.safeParse({
			challengeId: CHALLENGE_ID,
			days: value,
		}).success;

	it("takes 1 to 365 days, or none", () => {
		expect(days(1)).toBe(true);
		expect(days(30)).toBe(true);
		expect(days(365)).toBe(true);
		expect(days(null)).toBe(true);
	});

	it("refuses no days, more than a year, and a part day", () => {
		expect(days(0)).toBe(false);
		expect(days(366)).toBe(false);
		expect(days(1.5)).toBe(false);
	});
});

describe("createChallengeFromInput", () => {
	const window = {
		title: "April Running Man",
		startDate: "2026-04-01",
		endDate: "2026-04-15",
	};

	it("takes a poster or an earlier challenge as the source", () => {
		for (const source of [
			{ preset: "kash-passport" },
			{ challengeId: CHALLENGE_ID },
		]) {
			expect(
				createChallengeFromInput.safeParse({ ...window, source }).success,
			).toBe(true);
		}
	});

	it("refuses a preset that is not a poster, and a source naming both", () => {
		for (const source of [
			{ preset: "revive" },
			{ preset: "running-man", challengeId: CHALLENGE_ID },
		]) {
			expect(
				createChallengeFromInput.safeParse({ ...window, source }).success,
			).toBe(false);
		}
	});

	it("refuses an end before the start, against the end date's field, as the create does", () => {
		const parsed = createChallengeFromInput.safeParse({
			...window,
			startDate: "2026-04-15",
			endDate: "2026-04-01",
			source: { preset: "running-man" },
		});

		expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([
			["endDate"],
		]);
	});
});

describe("addChallengeMemberInput", () => {
	it("takes a challenge id and one agent code, trimmed", () => {
		const challengeId = crypto.randomUUID();

		expect(
			addChallengeMemberInput.parse({ challengeId, agentCode: " 70180023 " }),
		).toEqual({ challengeId, agentCode: "70180023" });
	});

	it("refuses a challenge id that is no uuid", () => {
		expect(
			addChallengeMemberInput.safeParse({
				challengeId: "april",
				agentCode: "70180023",
			}).success,
		).toBe(false);
	});
});
