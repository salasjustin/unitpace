import { readApproachTally } from "@/activity/activity.server";
import {
	type HistoryScreen,
	readHistoryScreenAs,
} from "@/activity/activity-history.server";
import { activityHistoryInput } from "@/activity/activity-inputs";
import {
	type CatalogueCategory,
	type Occupation,
	readOccupations,
} from "@/activity/catalogue.server";
import type { ApproachTally } from "@/activity/funnels";
import {
	readHelperChoices,
	readLoggableActivities,
} from "@/activity/log-activity.server";
import type { CountingSeat } from "@/auth/seat";
import {
	type RunningChallenge,
	readRunningChallenges,
} from "@/challenge/running-challenges.server";
import type { Db } from "@/db/client";
import type { HelperChoice } from "@/team/helper-choices";
import { leadsTeam } from "@/team/my-team.server";

export interface AgentArea {
	/** whether anyone reports to the seat: what turns its screens into a leader's */
	leadsTeam: boolean;
}

/** what the agent layout needs on every screen, in one worker call */
export async function readAgentAreaAs(
	db: Db,
	seat: CountingSeat,
	today: string,
): Promise<AgentArea> {
	if (seat.agentCode === null) return { leadsTeam: false };
	return { leadsTeam: await leadsTeam(db, seat.agentCode, today) };
}

/** the day home counts against, and the approaches already on it under each kind */
export interface ApproachDay {
	date: string;
	approaches: ApproachTally;
}

export interface AgentHome {
	/** null on a seat carrying no agent code */
	today: ApproachDay | null;
	/** what *Log activity* offers, so the sheet opens without a call of its own */
	loggable: CatalogueCategory[];
	/** the unit's occupation list, so *Schedule an appointment* offers it on the same load */
	occupations: Occupation[];
	/** who a practice meeting may credit: the unit's seats, the agent themselves left out */
	helpers: HelperChoice[];
}

/** Home's whole load, so the screen costs one worker call */
export async function readHomeAs(
	db: Db,
	seat: CountingSeat,
	today: string,
): Promise<AgentHome> {
	if (seat.agentCode === null)
		return {
			today: null,
			loggable: [],
			occupations: [],
			helpers: [],
		};
	const [approaches, loggable, occupations, helpers] = await Promise.all([
		readApproachTally(db, seat.agentCode, today),
		readLoggableActivities(db),
		readOccupations(db),
		readHelperChoices(db, seat.agentCode, today),
	]);
	return {
		today: { date: today, approaches },
		loggable,
		occupations,
		helpers,
	};
}

export interface ActivityScreen extends HistoryScreen {
	/** the seat's own code, which a challenge's standings mark as the agent's line */
	agentCode: string | null;
	/** every challenge running today the agent is a member of, soonest to end first */
	challenges: RunningChallenge[];
}

/**
 * Activity's whole load: its challenges and the event log's first page, so the screen costs one
 * worker call. the pages Show earlier days adds are `getMyHistory`'s, carrying no challenges
 */
export async function readActivityScreenAs(
	db: Db,
	seat: CountingSeat,
	today: string,
): Promise<ActivityScreen> {
	const [history, challenges] = await Promise.all([
		readHistoryScreenAs(db, seat, activityHistoryInput.parse({}), today),
		seat.agentCode === null
			? []
			: readRunningChallenges(db, seat.agentCode, today),
	]);
	return { ...history, agentCode: seat.agentCode, challenges };
}

/**
 * one challenge's page for a member, while it runs: null where the seat carries no agent code, is
 * no member of it, or it is not running on `today`, so a guessed id learns nothing
 */
export async function readMyChallengeAs(
	db: Db,
	seat: CountingSeat,
	challengeId: string,
	today: string,
): Promise<RunningChallenge | null> {
	if (seat.agentCode === null) return null;
	const running = await readRunningChallenges(db, seat.agentCode, today);
	return running.find(({ id }) => id === challengeId) ?? null;
}
