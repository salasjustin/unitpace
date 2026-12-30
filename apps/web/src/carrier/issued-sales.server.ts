import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { agentDisplayName } from "@/db/agent";
import type { Db } from "@/db/client";
import { agent, napRow, plan, user } from "@/db/schema";
import { toCentavo } from "./money";

export interface RecentSale {
	/** manila yyyy-mm-dd */
	date: string;
	/** the seat's or roster's name, else the carrier's own spelling on the row */
	agentName: string;
	/** the short name the um gave the plan, else its full name, else the bare carrier code */
	planLabel: string;
	/** the carrier's case count: 1, 0 or -1, negative on a reversal */
	cases: number;
	api: number;
}

/**
 * the last row a page ended on. the tiebreak is sqlite's rowid rather than the primary key, which
 * would put a policy number on the wire (spec/product.md §1: no sales screen lists one). the
 * import upserts in place, so a stored row keeps its rowid
 */
export interface RecentSalesCursor {
	date: string;
	row: number;
}

export interface RecentSalesPage {
	rows: RecentSale[];
	/** null on the last page */
	next: RecentSalesCursor | null;
}

/** fixed here rather than taken from the caller, so no request reads the whole ledger at once */
export const RECENT_SALES_PAGE = 10;

const rowId = sql<number>`${napRow}.rowid`;

/**
 * the unit's issued sales one nap ledger row at a time, newest first: every stored row, the same
 * rows readPerformance sums, a reversal kept as its own row with its own sign
 */
export async function readRecentSales(
	db: Db,
	{ after, limit }: { after?: RecentSalesCursor; limit: number },
): Promise<RecentSalesPage> {
	const found = await db
		.select({
			row: rowId,
			date: napRow.transactionDate,
			agentName: sql<string>`coalesce(${agentDisplayName}, ${napRow.agentName})`,
			planLabel: sql<string>`coalesce(${plan.shortName}, ${plan.fullName}, ${napRow.contractTypeCode})`,
			cases: napRow.ccCredit,
			api: napRow.api,
		})
		.from(napRow)
		.leftJoin(agent, eq(agent.agentCode, napRow.agentCode))
		.leftJoin(user, eq(user.agentCode, napRow.agentCode))
		.leftJoin(plan, eq(plan.napCode, napRow.contractTypeCode))
		.where(
			after &&
				or(
					lt(napRow.transactionDate, after.date),
					and(eq(napRow.transactionDate, after.date), lt(rowId, after.row)),
				),
		)
		.orderBy(desc(napRow.transactionDate), desc(rowId))
		// one past the page says whether another follows
		.limit(limit + 1);

	const page = found.slice(0, limit);
	const last = page.at(-1);
	return {
		rows: page.map(({ row: _, ...sale }) => ({
			...sale,
			api: toCentavo(sale.api),
		})),
		next:
			found.length > limit && last ? { date: last.date, row: last.row } : null,
	};
}
