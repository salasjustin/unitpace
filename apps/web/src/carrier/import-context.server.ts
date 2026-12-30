import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agent, carrierSnapshot, plan as planTable } from "@/db/schema";
import { manilaDate } from "@/lib/manila-day";
import type { ReportType } from "./report";

/**
 * what the browser needs to name a draft's decisions before anything is written: the codes the
 * roster and the plan catalogue already hold, so a file's own codes can be set against them, and
 * the newest pull per report, so a stale file is caught while the draft is still hers to fix.
 */
export interface ImportContext {
	/** every code the agent table holds, so the browser can name the ones its files add */
	agentCodes: string[];
	/** every plan's nap code, retired ones included — a retired plan is claimed, not missing */
	planCodes: string[];
	/**
	 * the newest stored pull's coverage end per report. only the agent list refuses on this value
	 * alone: a nap pull is refused against the newest of its own coverage year, so an older year's
	 * backfill is never stale, and a policies issued pull is never refused at all
	 */
	newestPull: Partial<Record<ReportType, string>>;
	/**
	 * the manila day of the newest stored import per report, off `importedAt` — the day the file
	 * was uploaded, not the window it covers. a report never imported has no entry
	 */
	lastUploaded: Partial<Record<ReportType, string>>;
}

export async function readImportContext(db: Db): Promise<ImportContext> {
	const [agents, plans, pulls] = await db.batch([
		db.select({ agentCode: agent.agentCode }).from(agent),
		db.select({ napCode: planTable.napCode }).from(planTable),
		db
			.select({
				reportType: carrierSnapshot.reportType,
				newest: sql<string>`max(${carrierSnapshot.coverageTo})`,
				uploadedAt: sql<number>`max(${carrierSnapshot.importedAt})`,
			})
			.from(carrierSnapshot)
			.groupBy(carrierSnapshot.reportType),
	]);

	const newestPull: Partial<Record<ReportType, string>> = {};
	const lastUploaded: Partial<Record<ReportType, string>> = {};
	for (const pull of pulls) {
		newestPull[pull.reportType] = pull.newest;
		lastUploaded[pull.reportType] = manilaDate(new Date(pull.uploadedAt));
	}
	return {
		agentCodes: agents.map((row) => row.agentCode),
		planCodes: plans.map((row) => row.napCode),
		newestPull,
		lastUploaded,
	};
}
