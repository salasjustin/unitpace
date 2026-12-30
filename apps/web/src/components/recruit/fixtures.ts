import type {
	MyJourney,
	MyJourneyGroup,
	MyJourneyItem,
} from "@/recruit/my-journey.server";

const doneGroups: MyJourneyGroup[] = [
	{
		id: "career-preview",
		name: "Career preview",
		state: "done",
		done: 1,
		total: 1,
		doneOn: "2026-03-28",
		via: "session",
	},
	{
		id: "application",
		name: "Application",
		state: "done",
		done: 4,
		total: 4,
		doneOn: "2026-04-06",
	},
];

/** on the board's *exam* case: the fee is where they are, two groups ahead, more past them */
export const atExamFee: MyJourney = {
	examRoute: "IIAP Online Traditional",
	groups: [
		...doneGroups,
		{
			id: "exam",
			name: "Exam",
			state: "current",
			done: 2,
			total: 5,
			items: [
				{
					name: "Registration form",
					kind: "tick",
					state: "done",
					doneOn: "2026-04-10",
				},
				{
					name: "Official receipt",
					kind: "tick",
					state: "done",
					doneOn: "2026-04-11",
				},
				{ name: "Exam fee", kind: "payment", state: "current" },
				{ name: "Registered for the exam", kind: "tick", state: "open" },
				{ name: "Exam sitting", kind: "dated", state: "open" },
			],
		},
		{
			id: "mtm-debriefing",
			name: "MTM debriefing",
			state: "ahead",
			done: 0,
			total: 2,
		},
		{ id: "btc", name: "BTC", state: "ahead", done: 0, total: 1 },
	],
	more: true,
};

/** the exam fee still due, and the sitting already down for a session */
export const examSittingScheduled = (
	scheduled: NonNullable<MyJourneyItem["scheduled"]>,
): MyJourney => ({
	...atExamFee,
	groups: atExamFee.groups.map((group) =>
		group.state === "current"
			? {
					...group,
					items: group.items.map((item) =>
						item.name === "Exam sitting" ? { ...item, scheduled } : item,
					),
				}
			: group,
	),
});

const beforeCoding: MyJourneyGroup[] = [
	...doneGroups,
	{
		id: "exam",
		name: "Exam",
		state: "done",
		done: 12,
		total: 12,
		doneOn: "2026-04-22",
	},
	{
		id: "mtm-debriefing",
		name: "MTM debriefing",
		state: "done",
		done: 2,
		total: 2,
		doneOn: "2026-05-16",
	},
	{
		id: "btc",
		name: "BTC",
		state: "done",
		done: 1,
		total: 1,
		doneOn: "2026-05-20",
	},
	{
		id: "licensing",
		name: "Licensing",
		state: "done",
		done: 1,
		total: 1,
		doneOn: "2026-05-21",
	},
	{
		id: "rop-1",
		name: "ROP 1",
		state: "done",
		done: 2,
		total: 2,
		doneOn: "2026-05-29",
	},
];

/** the admin has typed the code; the import has not yet carried the day appointed */
export const codeTyped: MyJourney = {
	examRoute: "IIAP Online Traditional",
	groups: [
		...beforeCoding,
		{
			id: "coding",
			name: "Coding",
			state: "current",
			done: 1,
			total: 2,
			items: [
				{ name: "Date coded", kind: "coded-on", state: "current" },
				{
					name: "Agent code",
					kind: "agent-code",
					state: "done",
					value: "70123456",
				},
			],
		},
	],
	more: false,
};

/** nothing of the coding pair done yet */
export const awaitingCoding: MyJourney = {
	...codeTyped,
	groups: [
		...beforeCoding,
		{
			id: "coding",
			name: "Coding",
			state: "current",
			done: 0,
			total: 2,
			items: [
				{ name: "Date coded", kind: "coded-on", state: "current" },
				{ name: "Agent code", kind: "agent-code", state: "open" },
			],
		},
	],
};

/** every group done: the board's *coded* case */
export const coded: MyJourney = {
	...codeTyped,
	groups: [
		...beforeCoding,
		{
			id: "coding",
			name: "Coding",
			state: "done",
			done: 2,
			total: 2,
			doneOn: "2026-06-03",
		},
	],
};
