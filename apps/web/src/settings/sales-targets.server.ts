import type { Db } from "@/db/client";
import { salesTarget } from "@/db/schema";

/** the two in force until the um stores any (spec/metrics.md §Performance — UM) */
export const TEAM_MONTHLY_DEFAULT = 600_000;
export const PER_AGENT_MONTHLY_DEFAULT = 100_000;

/** the *Edit targets* card, both figures in pesos a month */
export interface SalesTargets {
	teamMonthly: number;
	perAgentMonthly: number;
}

/** every stored row, for a caller that seeks more than one month through `targetsInForce` */
export const salesTargetRows = (db: Db) => db.select().from(salesTarget);

export type SalesTargetRow = Awaited<
	ReturnType<typeof salesTargetRows>
>[number];

/**
 * the pair in force for a manila month: the newest row effective on or before it, the spec's
 * defaults where none is. yyyy-mm sorts lexicographically as it sorts in time
 */
export function targetsInForce(
	rows: readonly SalesTargetRow[],
	month: string,
): SalesTargets {
	let newest: SalesTargetRow | undefined;
	for (const row of rows) {
		if (row.effectiveMonth > month) continue;
		if (!newest || row.effectiveMonth > newest.effectiveMonth) newest = row;
	}
	return {
		teamMonthly: newest?.teamMonthly ?? TEAM_MONTHLY_DEFAULT,
		perAgentMonthly: newest?.perAgentMonthly ?? PER_AGENT_MONTHLY_DEFAULT,
	};
}

export async function readSalesTargets(
	db: Db,
	month: string,
): Promise<SalesTargets> {
	return targetsInForce(await salesTargetRows(db), month);
}

/**
 * dates the pair at `month`, so months before it keep the target they were measured against
 * (spec/product.md §5, Edit targets). a second save the same month replaces that row rather than
 * failing on the key
 */
export async function saveSalesTargets(
	db: Db,
	values: SalesTargets,
	month: string,
): Promise<void> {
	await db
		.insert(salesTarget)
		.values({ effectiveMonth: month, ...values })
		.onConflictDoUpdate({ target: salesTarget.effectiveMonth, set: values });
}
