import { eq, max } from "drizzle-orm";
import type { Db } from "@/db/client";
import { account, agent, carrierSnapshot, user } from "@/db/schema";

/**
 * the providers a seat may link, in the order Profile draws their rows. the closed set: google is
 * the only one auth.server.ts configures and trusts, and better auth refuses any other as untrusted
 */
export const LINKABLE_PROVIDERS = ["google"] as const;

export type LinkableProvider = (typeof LINKABLE_PROVIDERS)[number];

export interface ProviderLink {
	provider: LinkableProvider;
	linked: boolean;
}

/** the *Agent record* block: the carrier's own reading of the seat, never the seat's of itself */
export interface AgentRecord {
	agentCode: string;
	/** as the agent list spells it; null until a pull names the code */
	name: string | null;
	/** yyyy-mm-dd; null where no pull has carried a Date Appointed for the code */
	appointmentDate: string | null;
}

export interface AgentProfile {
	/** the agent's own, typed here; null until they type one */
	mobile: string | null;
	/** one entry per linkable provider, linked or not — the screen draws a row either way */
	providers: ProviderLink[];
	/** null on a seat with no agent code, and on one the carrier has never reported */
	record: AgentRecord | null;
	/**
	 * the newest stored agent list pull's coverage end, yyyy-mm-dd — what the record block is as
	 * of, since that report is where its three fields come from. null before the first one
	 */
	asOf: string | null;
}

/**
 * everything Profile draws that the session does not already carry (spec/product.md §3, Profile),
 * in one batch. no metrics: this screen reads no count, no point and no production
 */
export async function readAgentProfile(
	db: Db,
	seatId: string,
): Promise<AgentProfile> {
	const [[seat], linked, [pull]] = await db.batch([
		db
			.select({
				mobile: user.mobile,
				record: {
					agentCode: agent.agentCode,
					name: agent.name,
					appointmentDate: agent.appointmentDate,
				},
			})
			.from(user)
			// left: an admin carries no code, and a code the carrier has never reported has no row
			.leftJoin(agent, eq(agent.agentCode, user.agentCode))
			.where(eq(user.id, seatId))
			.limit(1),
		db
			.select({ providerId: account.providerId })
			.from(account)
			.where(eq(account.userId, seatId)),
		db
			.select({ asOf: max(carrierSnapshot.coverageTo) })
			.from(carrierSnapshot)
			.where(eq(carrierSnapshot.reportType, "AGENT_LIST")),
	]);

	const providerIds = new Set(linked.map((row) => row.providerId));
	return {
		// a cleared box reaches better auth as "", which is the same absence as never having typed one
		mobile: seat?.mobile || null,
		providers: LINKABLE_PROVIDERS.map((provider) => ({
			provider,
			linked: providerIds.has(provider),
		})),
		record: seat?.record ?? null,
		asOf: pull?.asOf ?? null,
	};
}
