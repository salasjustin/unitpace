import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { readRowClientCounts } from "./challenge-clients.server";
import {
	addChallengeMemberInput,
	addChallengeRowInput,
	addOnTheSpotRowInput,
	createChallengeFromInput,
	createChallengeGroupInput,
	createChallengeInput,
	deleteChallengeGroupInput,
	deleteChallengeInput,
	deleteChallengeRowInput,
	editChallengeRowInput,
	readChallengeInput,
	renameChallengeGroupInput,
	renameChallengeInput,
	reorderChallengeGroupsInput,
	reorderChallengeRowsInput,
	rescheduleChallengeInput,
	setChallengeFirstDaysInput,
	setChallengeGoalInput,
	setChallengeMembersInput,
	setChallengePrizeInput,
	setChallengeRowGroupInput,
} from "./challenge-inputs";
import {
	addChallengeMember,
	addChallengeRow,
	addOnTheSpotRow,
	createChallenge,
	createChallengeGroup,
	deleteChallenge,
	deleteChallengeGroup,
	deleteChallengeRow,
	editChallengeRow,
	readChallenge,
	readChallenges,
	renameChallenge,
	renameChallengeGroup,
	reorderChallengeGroups,
	reorderChallengeRows,
	rescheduleChallenge,
	setChallengeFirstDays,
	setChallengeGoal,
	setChallengeMembers,
	setChallengePrize,
	setChallengeRowGroup,
} from "./compose-challenge.server";
import { createChallengeFrom, readPresets } from "./start-challenge.server";

export const getChallenges = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => readChallenges(getDb()));

/** the posters and the unit's own challenges, for the new challenge's modal */
export const getPresets = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => readPresets(getDb()));

/** null when no challenge holds the id; the route turns that into its not-found */
export const getChallenge = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(readChallengeInput)
	.handler(({ data }) => readChallenge(getDb(), data.challengeId));

/**
 * how many of the unit's clients each client-condition row pays for, and their jobs, never who.
 * apart from `getChallenge` so the compose screen, which reloads on every edit, never pays for it
 */
export const getRowClientCounts = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(readChallengeInput)
	.handler(({ data }) => readRowClientCounts(getDb(), data.challengeId));

/**
 * every write below is reachable without the screen that draws it, so the seat is the middleware's
 * to say and the write refuses an agent a second time — that rule is the one a test can call
 */
export const addChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(createChallengeInput)
	.handler(({ data, context }) =>
		createChallenge(getDb(), { ...data, actor: context.seat.role }),
	);

/** a new challenge holding a poster's or an earlier challenge's rows, never its window or members */
export const addChallengeFrom = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(createChallengeFromInput)
	.handler(({ data, context }) =>
		createChallengeFrom(getDb(), { ...data, actor: context.seat.role }),
	);

export const retitleChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameChallengeInput)
	.handler(({ data, context }) =>
		renameChallenge(getDb(), { ...data, actor: context.seat.role }),
	);

export const moveChallengeWindow = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(rescheduleChallengeInput)
	.handler(({ data, context }) =>
		rescheduleChallenge(getDb(), {
			...data,
			actor: context.seat.role,
			today: manilaDate(),
		}),
	);

export const removeChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteChallengeInput)
	.handler(({ data, context }) =>
		deleteChallenge(getDb(), { ...data, actor: context.seat.role }),
	);

export const addRowToChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addChallengeRowInput)
	.handler(({ data, context }) =>
		addChallengeRow(getDb(), { ...data, actor: context.seat.role }),
	);

export const setRowDials = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(editChallengeRowInput)
	.handler(({ data, context }) =>
		editChallengeRow(getDb(), { ...data, actor: context.seat.role }),
	);

export const removeChallengeRow = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteChallengeRowInput)
	.handler(({ data, context }) =>
		deleteChallengeRow(getDb(), { ...data, actor: context.seat.role }),
	);

export const orderChallengeRows = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(reorderChallengeRowsInput)
	.handler(({ data, context }) =>
		reorderChallengeRows(getDb(), { ...data, actor: context.seat.role }),
	);

export const setMembersOfChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setChallengeMembersInput)
	.handler(({ data, context }) =>
		setChallengeMembers(getDb(), { ...data, actor: context.seat.role }),
	);

/** the agent detail's add: one member, never the whole set, so it races no other editor */
export const addMemberToChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addChallengeMemberInput)
	.handler(({ data, context }) =>
		addChallengeMember(getDb(), {
			...data,
			actor: context.seat.role,
			today: manilaDate(),
		}),
	);

export const setGoalOfChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setChallengeGoalInput)
	.handler(({ data, context }) =>
		setChallengeGoal(getDb(), { ...data, actor: context.seat.role }),
	);

export const setPrizeOfChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setChallengePrizeInput)
	.handler(({ data, context }) =>
		setChallengePrize(getDb(), { ...data, actor: context.seat.role }),
	);

export const setFirstDaysOfChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setChallengeFirstDaysInput)
	.handler(({ data, context }) =>
		setChallengeFirstDays(getDb(), { ...data, actor: context.seat.role }),
	);

export const addGroupToChallenge = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(createChallengeGroupInput)
	.handler(({ data, context }) =>
		createChallengeGroup(getDb(), { ...data, actor: context.seat.role }),
	);

export const retitleChallengeGroup = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameChallengeGroupInput)
	.handler(({ data, context }) =>
		renameChallengeGroup(getDb(), { ...data, actor: context.seat.role }),
	);

export const orderChallengeGroups = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(reorderChallengeGroupsInput)
	.handler(({ data, context }) =>
		reorderChallengeGroups(getDb(), { ...data, actor: context.seat.role }),
	);

export const removeChallengeGroup = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteChallengeGroupInput)
	.handler(({ data, context }) =>
		deleteChallengeGroup(getDb(), { ...data, actor: context.seat.role }),
	);

export const moveRowToGroup = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(setChallengeRowGroupInput)
	.handler(({ data, context }) =>
		setChallengeRowGroup(getDb(), { ...data, actor: context.seat.role }),
	);

export const addRowOnTheSpot = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addOnTheSpotRowInput)
	.handler(({ data, context }) =>
		addOnTheSpotRow(getDb(), { ...data, actor: context.seat.role }),
	);
