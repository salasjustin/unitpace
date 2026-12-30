import {
	countPersistencyMissing,
	pickableMonths,
} from "@/carrier/persistency.server";
import type { Db } from "@/db/client";
import type { SeatRole } from "@/db/schema";

/** agents in force over a month with no persistency rate entered for it */
export interface PersistencyMissing {
	count: number;
	/** yyyy-mm */
	month: string;
}

/**
 * the persistency (!)'s reading, for seats with the um nav; null for an agent, who pays no read.
 * the month is the one the persistency page opens on: pru states a month's rates after it ends, so
 * the current month could never be cleared from there. a notice, never a gate: a failed count reads
 * as null, no (!), rather than failing the um area's guard
 */
export async function missingPersistencyFor(
	db: Db,
	role: SeatRole,
	today: string,
): Promise<PersistencyMissing | null> {
	if (role === "agent") return null;
	const month = pickableMonths(today)[0];
	try {
		return { count: await countPersistencyMissing(db, month), month };
	} catch (error) {
		console.error("persistency count not read", error);
		return null;
	}
}
