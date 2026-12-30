import { expect, it } from "vitest";
import {
	activityHistoryInput,
	approachAdjustInput,
	logActivityInput,
	recordActivityInput,
	unitEventInput,
	unitEventRowsRemoveInput,
} from "./activity-inputs";
import { APPROACH_PURPOSES } from "./funnels";

const onADay = { date: "2026-09-18" };

it("takes an approach's purpose from the buttons home shows, and no other", () => {
	for (const purpose of APPROACH_PURPOSES) {
		expect(
			recordActivityInput.parse({
				...onADay,
				what: { funnelStep: "approached", purpose },
			}),
		).toEqual({ ...onADay, what: { funnelStep: "approached", purpose } });
	}

	// the plain approach is the absent tag, not a fifth member of the set
	expect(
		recordActivityInput.parse({
			...onADay,
			what: { funnelStep: "approached" },
		}),
	).toEqual({ ...onADay, what: { funnelStep: "approached" } });
	expect(
		recordActivityInput.safeParse({
			...onADay,
			what: { funnelStep: "approached", purpose: "referral" },
		}).success,
	).toBe(false);
});

it("takes a burst of taps under the kinds home offers, and bounds it", () => {
	const burst = { ...onADay, deltas: { plain: 3, sell: -1 } };
	expect(approachAdjustInput.parse(burst)).toEqual(burst);

	// a burst of tapping, not an import, and not a kind no button can press
	expect(
		approachAdjustInput.safeParse({ ...onADay, deltas: { plain: 5000 } })
			.success,
	).toBe(false);
	expect(
		approachAdjustInput.safeParse({ ...onADay, deltas: { plain: 1.5 } })
			.success,
	).toBe(false);
	expect(
		approachAdjustInput.safeParse({ ...onADay, deltas: { referral: 1 } })
			.success,
	).toBe(false);
});

it("takes the activity the sheet picked and its variants, and carries no funnel step", () => {
	const post = {
		...onADay,
		activityTypeId: "post",
		variantIds: ["post-where-fb-wall", "post-for-branding"],
	};
	expect(logActivityInput.parse(post)).toEqual(post);

	// an activity that asks nothing sends nothing: *Client servicing* has no variants at all
	expect(
		logActivityInput.parse({ ...onADay, activityTypeId: "client-servicing" }),
	).toEqual({ ...onADay, activityTypeId: "client-servicing", variantIds: [] });

	// the sheet's shape has no branch for a funnel step, so one sent alongside never reaches a write
	expect(
		logActivityInput.parse({
			...onADay,
			activityTypeId: "post",
			funnelStep: "approached",
			purpose: "selling",
		}),
	).toEqual({ ...onADay, activityTypeId: "post", variantIds: [] });
	expect(
		logActivityInput.safeParse({
			...onADay,
			what: { funnelStep: "approached" },
		}).success,
	).toBe(false);

	// an id is a slug a picker handed back, never prose somebody typed
	expect(
		logActivityInput.safeParse({ ...onADay, activityTypeId: "Post it!" })
			.success,
	).toBe(false);
});

it("takes the helper a practice meeting tags, as a code and not a name", () => {
	const tagged = {
		...onADay,
		activityTypeId: "practice-meeting",
		variantIds: [],
		helpedBy: "70106412",
	};
	expect(logActivityInput.parse(tagged)).toEqual(tagged);

	// absent is the untagged meeting, and the write is what holds a tag to a creditable activity
	expect(
		logActivityInput.parse({ ...onADay, activityTypeId: "practice-meeting" }),
	).toEqual({ ...onADay, activityTypeId: "practice-meeting", variantIds: [] });

	// a picker hands back a code; anything carrying a space or a comma is somebody's name
	expect(
		logActivityInput.safeParse({ ...tagged, helpedBy: "VILLAMOR, KARINA" })
			.success,
	).toBe(false);
	expect(logActivityInput.safeParse({ ...tagged, helpedBy: "" }).success).toBe(
		false,
	);
});

it("takes the um's tick list and carries no inviter and no guest off it", () => {
	const event = {
		...onADay,
		activityTypeId: "attend",
		variantIds: ["attend-career-orientation"],
		attendees: [{ agentCode: "70106412", variantIds: [] }],
	};

	// the fields are absent rather than ignored, so nothing downstream can look for one
	expect(
		unitEventInput.parse({
			...event,
			inviter: "70106114",
			guest: "Rosa Villamor",
		}),
	).toEqual(event);
	// a tick list with nobody on it is not an event
	expect(unitEventInput.safeParse({ ...event, attendees: [] }).success).toBe(
		false,
	);
});

it("takes the rows a removal names, each by the day it sits on and the row on it", () => {
	const rows = [
		{
			agentCode: "70106412",
			activityId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
		},
	];

	expect(unitEventRowsRemoveInput.parse({ rows })).toEqual({ rows });
	// nothing to remove is not a press, and an activity id is a uuid rather than a catalogue slug
	expect(unitEventRowsRemoveInput.safeParse({ rows: [] }).success).toBe(false);
	expect(
		unitEventRowsRemoveInput.safeParse({
			rows: [{ agentCode: "70106412", activityId: "attend" }],
		}).success,
	).toBe(false);
});

it("takes a page of History's days, and bounds how many one call may ask for", () => {
	// the first page starts at today, which the read then holds to the days already over
	expect(activityHistoryInput.parse({})).toEqual({ limit: 30 });
	expect(
		activityHistoryInput.parse({ before: "2026-09-18", limit: 60 }),
	).toEqual({ before: "2026-09-18", limit: 60 });
	expect(activityHistoryInput.safeParse({ limit: 61 }).success).toBe(false);
	expect(activityHistoryInput.safeParse({ limit: 0 }).success).toBe(false);
});
