import type * as z from "zod";
import type { CountingSeat } from "@/auth/seat";
import { readAgentSalesAs } from "@/carrier/agent-sales.server";
import { periodOf } from "@/carrier/performance.server";
import { readPromotionAs } from "@/carrier/promotion.server";
import type { Db } from "@/db/client";
import { readUnitAgentFilter } from "@/team/unit-agent-filter.server";
import { readLeaderboard } from "./leaderboard.server";
import type {
	productionInput,
	unitAgentProductionInput,
} from "./production-inputs";
import { readRankField } from "./rank-field.server";
import { readWhereYouRankAs } from "./where-you-rank.server";

/**
 * the Production screen as `seat` reads it: their carrier period, promotion gates and own rank, and
 * the unit's board with their row marked
 */
export async function readProductionAs(
	db: Db,
	seat: CountingSeat,
	input: z.output<typeof productionInput>,
	today: string,
) {
	const view = { ...input, date: today };
	const period = periodOf(view);
	const fieldRead = readRankField(db, period);
	const [carrier, promotion, field] = await Promise.all([
		readAgentSalesAs(
			db,
			seat,
			view,
			fieldRead.then((read) => read.pulls),
		),
		readPromotionAs(db, seat, today),
		fieldRead,
	]);
	const [rank, leaderboard] = await Promise.all([
		readWhereYouRankAs(db, seat, today, field),
		readLeaderboard(db, seat, period, field),
	]);
	return { carrier, promotion, rank, leaderboard };
}

/**
 * the um's agent filter on their Production: the agents it offers, and the named agent's screen
 * exactly as that agent reads it. `production` is null with no agent named, or one the unit's table
 * has never carried; a delisted agent is still on the table and still read
 */
export async function readUnitAgentProduction(
	db: Db,
	{ agent, ...input }: z.output<typeof unitAgentProductionInput>,
	today: string,
) {
	const filter = await readUnitAgentFilter(db, agent, today);
	return {
		choices: filter.choices,
		production:
			filter.agent === null
				? null
				: await readProductionAs(db, { agentCode: filter.agent }, input, today),
	};
}
