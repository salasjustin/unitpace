import { describe, expect, it } from "vitest";
import type { HistoryEvent } from "@/activity/activity-history.server";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import { eventQuestions, readEvent } from "./history-event";

const LOGGABLE: CatalogueCategory[] = [
	{
		id: "advertisement",
		name: "Advertisement",
		activities: [
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: "where",
						variants: [
							{ id: "fb-wall", name: "FB wall", defaultPoints: null },
							{ id: "fb-story", name: "FB story", defaultPoints: null },
						],
					},
				],
			},
			{
				id: "kash",
				name: "KASH session",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [],
			},
		],
	},
];

const event = (over: Partial<HistoryEvent>): HistoryEvent => ({
	activityIds: ["a1"],
	time: "17:40",
	what: {
		funnelStep: "approached",
		purpose: null,
		clientAlias: null,
		clientId: null,
	},
	cause: { by: "agent" },
	helper: null,
	correctable: true,
	removable: true,
	...over,
});

describe("readEvent", () => {
	it("counts a day of approaches inside the funnel's own noun, and nowhere else", () => {
		expect(readEvent(event({ activityIds: ["a1", "a2", "a3"] }))).toEqual({
			what: "3 approaches",
			tags: [],
			repeat: null,
		});
		expect(readEvent(event({})).what).toBe("1 approach");
	});

	it("names what an approach was for", () => {
		expect(
			readEvent(
				event({
					activityIds: ["a1", "a2"],
					what: {
						funnelStep: "approached",
						purpose: "invite",
						clientAlias: null,
						clientId: null,
					},
				}),
			).what,
		).toBe("2 approaches to invite");
	});

	it("carries the agent's own alias for the person a move was on", () => {
		expect(
			readEvent(
				event({
					what: {
						funnelStep: "presented",
						purpose: null,
						clientAlias: "Dr. Mango",
						clientId: "client-1",
					},
					cause: { by: "client_move" },
				}),
			).what,
		).toBe("Presented to Dr. Mango");
	});

	it("falls back to the step alone where no alias names the person", () => {
		expect(
			readEvent(
				event({
					what: {
						funnelStep: "submitted",
						purpose: null,
						clientAlias: null,
						clientId: null,
					},
					cause: { by: "client_move" },
				}),
			).what,
		).toBe("Submitted");
	});

	it("names no person where the phrase carries none", () => {
		expect(
			readEvent(
				event({
					what: {
						funnelStep: "submitted",
						purpose: null,
						clientAlias: null,
						clientId: null,
					},
					cause: { by: "client_move" },
				}),
			).person,
		).toBeUndefined();
	});

	it("keeps an activity's name whole and its answers beside it", () => {
		expect(
			readEvent(
				event({
					what: {
						activityTypeId: "post",
						activityName: "Post",
						variantNames: ["FB wall", "Branding"],
					},
				}),
			),
		).toEqual({
			what: "Post",
			tags: ["FB wall", "Branding"],
			repeat: null,
		});
	});

	it("reads the worst line as four facts and joins none of them", () => {
		expect(
			readEvent(
				event({
					activityIds: ["a2", "a1"],
					what: {
						activityTypeId: "post",
						activityName: "Post",
						variantNames: ["FB wall", "Gratitude"],
					},
					helper: { agentCode: "70106412", name: "Katrina" },
				}),
			),
		).toEqual({
			what: "Post",
			tags: ["FB wall", "Gratitude", "with Katrina"],
			repeat: 2,
		});
	});

	it("names the colleague the agent tagged on their own row", () => {
		expect(
			readEvent(
				event({
					what: {
						funnelStep: "presented",
						purpose: null,
						clientAlias: "Tito Rey",
						clientId: "client-1",
					},
					cause: { by: "client_move" },
					helper: { agentCode: "70106412", name: "Katrina" },
				}),
			),
		).toEqual({
			what: "Presented to Tito Rey",
			person: { lead: "Presented to", alias: "Tito Rey" },
			tags: ["with Katrina"],
			repeat: null,
		});
	});

	it("reads a borrowed row from the colleague's side", () => {
		const borrowed = {
			cause: { by: "helper", agentCode: "70100100", name: "Renato" },
			helper: null,
			correctable: false,
			removable: false,
		} as const;
		expect(
			readEvent(
				event({
					...borrowed,
					what: {
						funnelStep: "presented",
						purpose: null,
						clientAlias: null,
						clientId: null,
					},
				}),
			).what,
		).toBe("You helped Renato present");
		expect(
			readEvent(
				event({
					...borrowed,
					what: {
						activityTypeId: "practice-meeting",
						activityName: "Practice meeting",
						variantNames: [],
					},
				}),
			).what,
		).toBe("You helped Renato with Practice meeting");
	});
});

describe("eventQuestions", () => {
	it("asks an activity's own questions again", () => {
		const questions = eventQuestions(
			event({
				what: {
					activityTypeId: "post",
					activityName: "Post",
					variantNames: ["FB wall"],
				},
			}),
			LOGGABLE,
		);
		expect(questions).toEqual({
			kind: "activity",
			activity: LOGGABLE[0]?.activities[0],
		});
	});

	it("asks an approach what it was for, opening on the tag it carries", () => {
		expect(
			eventQuestions(
				event({
					what: {
						funnelStep: "approached",
						purpose: "hire",
						clientAlias: null,
						clientId: null,
					},
				}),
				LOGGABLE,
			),
		).toEqual({ kind: "approach", purpose: "hire" });
	});

	it("asks nothing of a folded line: which of the three has no answer", () => {
		expect(
			eventQuestions(event({ activityIds: ["a1", "a2", "a3"] }), LOGGABLE),
		).toBeNull();
	});

	it("asks nothing where the record says the line is not the agent's to correct", () => {
		expect(eventQuestions(event({ correctable: false }), LOGGABLE)).toBeNull();
	});

	it("asks nothing of a client's move, which its own page corrects", () => {
		expect(
			eventQuestions(
				event({
					what: {
						funnelStep: "presented",
						purpose: null,
						clientAlias: "Dr. Mango",
						clientId: "client-1",
					},
				}),
				LOGGABLE,
			),
		).toBeNull();
	});

	it("asks nothing of an activity with no questions, and none the picker has dropped", () => {
		const asksNothing = {
			activityTypeId: "kash",
			activityName: "KASH session",
			variantNames: [],
		};
		expect(eventQuestions(event({ what: asksNothing }), LOGGABLE)).toBeNull();
		expect(
			eventQuestions(
				event({
					what: {
						activityTypeId: "gone",
						activityName: "Gone",
						variantNames: ["one"],
					},
				}),
				LOGGABLE,
			),
		).toBeNull();
	});
});
