import type {
	ApproachPurpose,
	ChallengeStep,
	FunnelStep,
	RecordedBy,
} from "@/db/schema";

/**
 * the steps a client's own path is made of, in order. *approached* is none of them — an approach
 * carries no person at all — and nothing lies past *submitted*: *issued* is a unit figure from the
 * import, which carries policy numbers and agent codes and so can never be joined to an alias
 * (plan/activity-record/brief.md §Clients and the sales funnel)
 */
export const CLIENT_STEPS = [
	"presented",
	"closed",
	"submitted",
] as const satisfies readonly FunnelStep[];

export type ClientStep = (typeof CLIENT_STEPS)[number];

/**
 * what an approach can be made for, in the order home's counter offers them. built in beside the
 * funnel's steps for the same reason: nothing creates one and no path renames or deletes one. a
 * plain approach carries none — the null is the fourth button, not a member of this set
 */
export const APPROACH_PURPOSES = [
	"sell",
	"hire",
	"invite",
] as const satisfies readonly ApproachPurpose[];

/**
 * what a day's approaches are counted under: the purpose pressed, or `plain` for the approach that
 * carries none. the column's null is that plain approach, and a tally needs a key for it
 */
export type ApproachKind = ApproachPurpose | "plain";

/** the four buttons home offers, in their order: the plain approach leads the tagged ones */
export const APPROACH_KINDS = [
	"plain",
	...APPROACH_PURPOSES,
] as const satisfies readonly ApproachKind[];

/** one day's approaches under each kind, every kind present */
export type ApproachTally = Record<ApproachKind, number>;

/** what a burst of taps added up to; a negative takes that many approaches back out */
export type ApproachDeltas = Partial<Record<ApproachKind, number>>;

/** the kind a written approach counts under */
export const approachKindOf = (purpose: ApproachPurpose | null): ApproachKind =>
	purpose ?? "plain";

/** the tag a kind writes: none at all for the plain approach */
export const approachPurposeOf = (
	kind: ApproachKind,
): ApproachPurpose | null => (kind === "plain" ? null : kind);

/**
 * the one activity outside the sales funnel a helper tag hangs off. a slug rather than a column the
 * um could set: which activities carry credit is the pm's rule and furniture, not the unit's to
 * compose (plan/activity-record/activities.md §Productivity, *the agent, tagging who helped*). it
 * sits beside the funnel's own steps because the write's rule and the sheet's control share it
 */
export const PRACTICE_MEETING = "practice-meeting";

/** the practice meeting's one variant that credits someone: the agent names which senior helped */
export const PRACTICE_MEETING_WITH_A_SENIOR_AGENT =
	"practice-meeting-with-a-senior-agent";

/** whether a funnel step is one a client moves through, which is also whether it needs a client */
export const isClientStep = (step: ChallengeStep | null): step is ClientStep =>
	step !== null && (CLIENT_STEPS as readonly ChallengeStep[]).includes(step);

/**
 * who records a funnel step. the five sources on an activity row plus the admin, who ticks a
 * recruit's step: a recruitment step lands on the recruit's own record and never on an `activity`,
 * so `RecordedBy` stays the five (plan/activity-record/activities.md §Who records an event, which
 * lists five and then names the admin in the recruitment table)
 */
export type FunnelRecorder = RecordedBy | "admin";

export interface FunnelStepSpec {
	id: string;
	name: string;
	recordedBy: FunnelRecorder;
}

export interface Funnel {
	id: "sales" | "recruitment";
	name: string;
	steps: readonly FunnelStepSpec[];
}

/** the recruitment funnel's steps, which are also the eight fixed groups of a recruit's journey */
export const RECRUITMENT_STEPS = [
	{ id: "career-preview", name: "Career preview", recordedBy: "person" },
	{ id: "application", name: "Application", recordedBy: "admin" },
	{ id: "exam", name: "Exam", recordedBy: "admin" },
	{ id: "mtm-debriefing", name: "MTM debriefing", recordedBy: "admin" },
	{ id: "btc", name: "BTC", recordedBy: "admin" },
	{ id: "licensing", name: "Licensing", recordedBy: "admin" },
	{ id: "rop-1", name: "ROP 1", recordedBy: "admin" },
	{ id: "coding", name: "Coding", recordedBy: "import" },
] as const satisfies readonly FunnelStepSpec[];

export type RecruitmentGroup = (typeof RECRUITMENT_STEPS)[number]["id"];

/**
 * both funnels are built in and carry the import, so a step is furniture rather than data: nothing
 * creates one, no row holds one, and no path renames or deletes one (activities.md §Sales funnel,
 * §Recruitment funnel). the unit composes categories and activities around them.
 *
 * *issued* and *coding* are the import's ends of the two, read from the nightly prism file rather
 * than logged by anyone — which is why neither is in `FunnelStep`, the steps an activity may carry.
 * the recruitment steps between them belong to a recruit's record, not to an agent's day
 */
export const BUILT_IN_FUNNELS: readonly Funnel[] = [
	{
		id: "sales",
		name: "Sales funnel",
		steps: [
			// an approach carries no person at all, which is why it is the agent's own and not a move
			{ id: "approached", name: "Approached", recordedBy: "agent" },
			{ id: "presented", name: "Presented", recordedBy: "client_move" },
			{ id: "closed", name: "Closed", recordedBy: "client_move" },
			{ id: "submitted", name: "Submitted", recordedBy: "client_move" },
			{ id: "issued", name: "Issued", recordedBy: "import" },
		],
	},
	{
		id: "recruitment",
		name: "Recruitment funnel",
		steps: RECRUITMENT_STEPS,
	},
];
