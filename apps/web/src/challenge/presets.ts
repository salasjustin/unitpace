import type { RowBase, RowDials } from "./compose-challenge.server";
import type { RowRule } from "./score-challenge.server";

/**
 * the unit's three posters as furniture, like `BUILT_IN_FUNNELS`: nothing creates one and no row
 * holds one, so a database with only migrations applied already offers them. rows name the
 * catalogue by 0018's seeded slugs, which a rename keeps. line by line from
 * plan/activity-record/activities.md §Every poster line, and how it is expressed
 */
export const PRESET_IDS = [
	"running-man",
	"reward-yourself",
	"kash-passport",
] as const;

export type PresetId = (typeof PRESET_IDS)[number];

/** one poster line as a challenge row */
export interface PresetRow extends RowDials {
	/** the poster's words for the line, which a skipped row is named by */
	name: string;
	base: RowBase;
	rule: RowRule;
	/** one of the preset's own `groups`, or null for none */
	group: string | null;
}

export interface Preset {
	id: PresetId;
	title: string;
	description: string;
	/** the challenge's own headings, in order */
	groups: string[];
	/** in the poster's order */
	rows: PresetRow[];
	goal: { points: number } | null;
	prize: string | null;
	firstDaysFromCoded: number | null;
	/** poster lines the app cannot express, each with why */
	leftOut: string[];
}

/** a line's dials and conditions; one left out is no such dial or condition */
type Line = Partial<RowDials & RowRule> & {
	pointsEach: number;
	group?: string;
};

function line(name: string, base: RowBase, dials: Line): PresetRow {
	return {
		name,
		base,
		pointsEach: dials.pointsEach,
		forEveryN: dials.forEveryN ?? null,
		dailyCap: dials.dailyCap ?? null,
		totalCap: dials.totalCap ?? null,
		rule: {
			countDays: dials.countDays ?? false,
			minApi: dials.minApi ?? null,
		},
		group: dials.group ?? null,
	};
}

const on = (activityTypeId: string, ...variantIds: string[]): RowBase => ({
	activityTypeId,
	variantIds,
});

const runningMan: Preset = {
	id: "running-man",
	title: "April Running Man",
	description: "Eleven point activities with daily caps, points into cash.",
	groups: [],
	rows: [
		line(
			"FB post branding",
			on("post", "post-where-fb-wall", "post-for-branding"),
			{ pointsEach: 3, dailyCap: 6 },
		),
		line("FB story", on("post", "post-where-fb-story"), {
			pointsEach: 3,
			dailyCap: 6,
		}),
		line(
			"Morning greetings in main GC",
			on("unit-gc", "unit-gc-morning-huddle"),
			{ pointsEach: 2 },
		),
		line(
			"Success and motivational quotes in GC",
			on("unit-gc", "unit-gc-quote-thread"),
			{ pointsEach: 3 },
		),
		// the pic and the quick sharing are proof, and nothing in the app holds proof
		line("Client meeting", { funnelStep: "presented" }, { pointsEach: 10 }),
		// the 20 recruitment approaches fold into this bucket: one counter holds both purposes
		line(
			"25 selling or recruitment approaches",
			{ funnelStep: "approached" },
			{ pointsEach: 10, forEveryN: 25, dailyCap: 10 },
		),
		line("Attend trainings", on("attend"), { pointsEach: 10 }),
		// the sharing in GC is proof too, so every close counts
		line("Sharing of closing", { funnelStep: "closed" }, { pointsEach: 20 }),
	],
	goal: null,
	prize: "Turn your points into cash.",
	firstDaysFromCoded: null,
	leftOut: [
		"5 pts presentation with the UM: a row cannot yet count only a presentation made with the UM",
		"15 pts every recruit who paid IC exam / MTM: a row cannot yet read a recruit's payment",
	],
};

/** 1 point a tick, once a day; the goal is each agent's */
const rewardYourself: Preset = {
	id: "reward-yourself",
	title: "Reward Yourself",
	description:
		"A week of daily ticks, one point each, a goal of 40 for each agent.",
	groups: [],
	rows: [
		line(
			"Post on FB wall, VUL informative branding",
			on("post", "post-where-fb-wall", "post-for-branding"),
			{ pointsEach: 1, dailyCap: 1 },
		),
		line(
			"MyDay Elite / PAA poster",
			on("post", "post-where-myday", "post-for-branding"),
			{ pointsEach: 1, dailyCap: 1 },
		),
		// the recruitment line's 30 FB friends are the same counter
		line(
			"Approach 30 FB friends",
			{ funnelStep: "approached" },
			{ pointsEach: 1, forEveryN: 30, dailyCap: 1 },
		),
		line(
			"At least 1 client presentation",
			{ funnelStep: "presented" },
			{ pointsEach: 1, totalCap: 1 },
		),
		line(
			"MyDay hiring poster",
			on("post", "post-where-myday", "post-for-hiring"),
			{ pointsEach: 1, dailyCap: 1 },
		),
		line("Post to 20 hiring groups", on("post", "post-where-hiring-groups"), {
			pointsEach: 1,
			forEveryN: 20,
			dailyCap: 1,
		}),
		line("KASH session, Mondays", on("attend", "attend-kash-session"), {
			pointsEach: 1,
			dailyCap: 1,
		}),
		line(
			"Business mastery, Wednesdays",
			on("attend", "attend-business-mastery"),
			{ pointsEach: 1, dailyCap: 1 },
		),
	],
	goal: { points: 40 },
	prize: "Cash incentive.",
	firstDaysFromCoded: null,
	leftOut: [
		"Special rookie training, Tuesdays: the catalogue holds rookie trainings 1 to 3 and no rookie training apart from them",
	],
};

/** sixteen squares, 1 point each, kept in the passport's own four groups */
const kashPassport: Preset = {
	id: "kash-passport",
	title: "Rookie K.A.S.H Passport",
	description:
		"Sixteen squares in a rookie’s first 30 days coded; ten earn the reward.",
	groups: ["Knowledge", "Attitude", "Skills", "Habits"],
	rows: [
		line("Attend rookie training 1", on("attend", "attend-rookie-training-1"), {
			pointsEach: 1,
			totalCap: 1,
			group: "Knowledge",
		}),
		line("Attend rookie training 2", on("attend", "attend-rookie-training-2"), {
			pointsEach: 1,
			totalCap: 1,
			group: "Knowledge",
		}),
		line("Attend rookie training 3", on("attend", "attend-rookie-training-3"), {
			pointsEach: 1,
			totalCap: 1,
			group: "Knowledge",
		}),
		line(
			"Practice sales presentation with UM",
			on("practice-meeting", "practice-meeting-with-the-um"),
			{ pointsEach: 1, totalCap: 1, group: "Knowledge" },
		),
		line(
			"Share a motivational quote in unit GC for 5 days",
			on("unit-gc", "unit-gc-quote-thread"),
			{
				pointsEach: 1,
				forEveryN: 5,
				countDays: true,
				totalCap: 1,
				group: "Attitude",
			},
		),
		line(
			"Ask a question related to Pru Life UK",
			on("unit-gc", "unit-gc-question-thread"),
			{ pointsEach: 1, totalCap: 1, group: "Attitude" },
		),
		line(
			"Actively engaging and sharing in unit",
			on("unit-gc", "unit-gc-sharing"),
			{ pointsEach: 1, totalCap: 1, group: "Attitude" },
		),
		line(
			"Grateful FB post as a financial advisor",
			on("post", "post-where-fb-wall", "post-for-gratitude"),
			{ pointsEach: 1, totalCap: 1, group: "Attitude" },
		),
		line(
			"Set up PRISM, Pruforce and practice encode own policy",
			on("prism-pruforce-setup", "prism-pruforce-setup-encoded-own-policy"),
			{ pointsEach: 1, totalCap: 1, group: "Skills" },
		),
		line(
			"At least 5 client presentations, closed or not",
			{ funnelStep: "presented" },
			{ pointsEach: 1, forEveryN: 5, totalCap: 1, group: "Skills" },
		),
		line(
			"Invite 10 people to our career orientation",
			{ funnelStep: "career-preview" },
			{ pointsEach: 1, forEveryN: 10, totalCap: 1, group: "Skills" },
		),
		line(
			"Attend unit and branch meeting and share your learning",
			on("attend", "attend-unit-or-branch-meeting", "attend-shared-learnings"),
			{ pointsEach: 1, totalCap: 1, group: "Skills" },
		),
		line(
			"Prepare prospect list of 50",
			on("prospect-list", "prospect-list-clients"),
			{ pointsEach: 1, totalCap: 1, group: "Habits" },
		),
		// the remainder toward 50 carries across days, so two days of 25 also earn it
		line(
			"Approach 50 people per day using our infograph",
			{ funnelStep: "approached" },
			{ pointsEach: 1, forEveryN: 50, totalCap: 1, group: "Habits" },
		),
		line(
			"At least 1 issued case of ₱36,000 API",
			{ funnelStep: "issued" },
			{ pointsEach: 1, totalCap: 1, minApi: 3_600_000, group: "Habits" },
		),
		line(
			"Attend 2 of 3 business mastery and share learnings",
			on("attend", "attend-business-mastery", "attend-shared-learnings"),
			{ pointsEach: 1, forEveryN: 2, totalCap: 1, group: "Habits" },
		),
	],
	goal: { points: 10 },
	prize:
		"10 of 16: buffet treat. 10 of 16 and an issued case of ₱36,000 API: ₱2,020 and the buffet treat.",
	firstDaysFromCoded: 30,
	leftOut: [
		"Signed by your UM and AUM: every square scores when it is logged, with no sign-off and no proof",
	],
};

export const PRESETS: readonly Preset[] = [
	runningMan,
	rewardYourself,
	kashPassport,
];
