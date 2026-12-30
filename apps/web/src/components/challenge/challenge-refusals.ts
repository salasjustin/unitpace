import type {
	AddChallengeRowResult,
	ChallengeWriteResult,
	CreateChallengeGroupResult,
	CreateChallengeResult,
	DeleteChallengeGroupResult,
	DeleteChallengeRowResult,
	EditChallengeRowResult,
	RenameChallengeGroupResult,
	ReorderChallengeGroupsResult,
	RescheduleChallengeResult,
	SetChallengeMembersResult,
	SetChallengeRowGroupResult,
} from "@/challenge/compose-challenge.server";

/** every refusal a challenge write answers with, taken off the writes so a renamed reason is a type error here */
export type ChallengeRefusal = Extract<
	| AddChallengeRowResult
	| ChallengeWriteResult
	| CreateChallengeGroupResult
	| CreateChallengeResult
	| DeleteChallengeGroupResult
	| DeleteChallengeRowResult
	| EditChallengeRowResult
	| RenameChallengeGroupResult
	| ReorderChallengeGroupsResult
	| RescheduleChallengeResult
	| SetChallengeMembersResult
	| SetChallengeRowGroupResult,
	{ ok: false }
>;

type Worded = {
	[Reason in ChallengeRefusal["reason"]]: (
		refusal: Extract<ChallengeRefusal, { reason: Reason }>,
	) => string;
};

const WORDING: Worded = {
	// no control here can reach it: the middleware turns an agent away first
	agent_seat: () => "Only the unit manager composes challenges.",
	unknown_challenge: () => "That challenge is gone. Go back to Challenges.",
	// the composer draws a begun start fixed, so only a page loaded before it began reaches this
	start_locked: () =>
		"This challenge has started, so its start date stays as it is.",
	end_in_past: () =>
		"A challenge that has started can’t end before today. Pick today or later.",
	unknown_activity: () => "That activity is gone. Pick another.",
	// the catalogue the details were drawn from is stale, so picking again needs it read again
	variant_not_on_activity: () =>
		"One of those details is no longer on the activity. Reload the page and pick again.",
	min_api_not_on_issued: () =>
		"Only an Issued row can have a minimum API per case.",
	// the fields are drawn on a client step alone, so only a stale page reaches it
	client_not_on_client_step: () =>
		"Only a Presented, Closed or Submitted row can pick its clients. Reload to see the row.",
	unknown_occupation: () =>
		"That occupation is off the unit’s list now. Reload the page and pick again.",
	unknown_row: () => "That row is gone. Reload to see the challenge.",
	unknown_agents: ({ agentCodes }) =>
		`Not on the team: ${agentCodes.join(", ")}. Untick ${
			agentCodes.length === 1 ? "that code" : "those codes"
		} and save again.`,
	inactive_agent: () =>
		"One of those agents is tagged inactive. Untick them and save again.",
	// only a group's name reaches here: the on-the-spot activity words its own, naming the category
	duplicate_name: ({ held }) =>
		`This challenge already has a group “${held.name}”.`,
	unknown_group: () => "That group is gone. Reload to see the challenge.",
	group_not_on_challenge: () =>
		"That group is gone. Reload to see the challenge.",
	groups_changed: () =>
		"The groups changed since this page loaded. Reload and try again.",
};

export function challengeRefusal(refusal: ChallengeRefusal): string {
	// the key and its function are the same union member, which an index signature cannot express
	const word = WORDING[refusal.reason] as (r: ChallengeRefusal) => string;
	return word(refusal);
}

/** a write's answer read back as the refusal to draw, or null once it landed */
export const refusalLine = (
	result: { ok: true } | ChallengeRefusal,
): string | null => (result.ok ? null : challengeRefusal(result));

export const SAVE_FAILED = "That didn’t save. Try again.";
