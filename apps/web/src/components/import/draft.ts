import type { Identified } from "@/carrier/identify";
import type { ImportContext } from "@/carrier/import-context.server";
import type { ChosenAgent, SaveChoicesPayload } from "@/carrier/import-inputs";
import type { NapProduct } from "@/carrier/nap";
import type { ReportType } from "@/carrier/report";
import { type IdentifiedAs, inImportOrder } from "./dropped-files";

/**
 * what the um has staged, held in the browser until she presses Save. importing again overwrites
 * it; Save writes everything and clears it.
 */

/**
 * every staged report under the reader's own result for it. mapped rather than
 * `Partial<Record<ReportType, Identified>>`, which would lose the tie: `staged.NAP` reaches nap's
 * rows and products without a cast
 */
export type StagedReads = { [R in ReportType]?: IdentifiedAs<R> };

export interface Draft {
	/**
	 * each staged file's reader result verbatim, not a reduced copy. two reasons: the `*Payload`
	 * builders in `dropped-files.ts` stay the only place a payload is shaped, and the readers have
	 * already dropped every column spec/import.md §Minimum data forbids keeping, so there is nothing
	 * left here for a reduced copy to strip
	 */
	staged: StagedReads;
	/**
	 * the staged file's own name and size, beside `staged` rather than wrapped around it: a wrapper
	 * would cost `staged.NAP` the typed reach into nap's rows that the mapped type exists for
	 */
	files: Partial<Record<ReportType, { name: string; size: number }>>;
	/** iso, set when the draft is first created and left alone by later staging */
	stagedAt: string;
}

/**
 * written out per report rather than through a computed key, which widens to a string index and
 * loses the mapped type's pairing of report to reader
 */
function withRead(staged: StagedReads, read: Identified): StagedReads {
	switch (read.report) {
		case "NAP":
			return { ...staged, NAP: read };
		case "AGENT_LIST":
			return { ...staged, AGENT_LIST: read };
		case "POLICIES_ISSUED":
			return { ...staged, POLICIES_ISSUED: read };
	}
}

/**
 * one read staged under the file it came off, replacing whatever that report held. a null draft is
 * the first file dropped
 */
export function stage(
	draft: Draft | null,
	read: Identified,
	file: { name: string; size: number },
	now = new Date().toISOString(),
): Draft {
	const base: Draft = draft ?? { staged: {}, files: {}, stagedAt: now };
	return {
		...base,
		staged: withRead(base.staged, read),
		// the two fields are copied out rather than the object kept: a `File` handed in whole would
		// put the workbook itself in the draft, and into indexeddb with it
		files: {
			...base.files,
			[read.report]: { name: file.name, size: file.size },
		},
	};
}

/** one report taken back off the draft, leaving the other two where they are */
export function unstage(draft: Draft, report: ReportType): Draft {
	const staged = { ...draft.staged };
	delete staged[report];
	const files = { ...draft.files };
	delete files[report];
	return { ...draft, staged, files };
}

/** every staged read, in the order their imports have to run */
export function stagedReads(draft: Draft): Identified[] {
	return inImportOrder(
		Object.values(draft.staged).filter((read) => read !== undefined),
	);
}

/** one agent code the staged files name that the roster has no row for */
export interface NewAgent {
	agentCode: string;
	/** as the file that named it spells it */
	name: string;
	/** which staged file named the code, so the list can say where it was read from */
	from: ReportType;
	/**
	 * the agent list row's dates, which is how she tells a new hire from one who has already left.
	 * absent for a code only nap names — a nap row carries no date of appointment at all, so the
	 * pair is missing rather than null, and null there means still appointed
	 */
	service?: { dateAppointed: string; dateTerminated: string | null };
}

export function newAgents(draft: Draft, context: ImportContext): NewAgent[] {
	const held = new Set(context.agentCodes);
	const found = new Map<string, NewAgent>();
	// the agent list is walked first so a code both files name keeps its spelling and its dates:
	// that file is the roster of record, and nap's agent name rides along on a sales row
	for (const row of draft.staged.AGENT_LIST?.rows ?? []) {
		if (held.has(row.agentCode) || found.has(row.agentCode)) continue;
		found.set(row.agentCode, {
			agentCode: row.agentCode,
			name: row.agentName,
			from: "AGENT_LIST",
			service: {
				dateAppointed: row.dateAppointed,
				dateTerminated: row.dateTerminated,
			},
		});
	}
	for (const row of draft.staged.NAP?.rows ?? []) {
		if (held.has(row.agentCode) || found.has(row.agentCode)) continue;
		found.set(row.agentCode, {
			agentCode: row.agentCode,
			name: row.agentName,
			from: "NAP",
		});
	}
	return [...found.values()];
}

/** one contract type code the staged nap read names that the plan catalogue has no plan for */
export interface NewProduct extends NapProduct {
	/** how many of this pull's nap rows sell it, so a code the pull barely sells reads apart from
	 * its mainstay. the plain row count — not `ccCredit`, which a reversal flips, not summed api */
	rowsInPull: number;
}

export function newProducts(
	draft: Draft,
	context: ImportContext,
): NewProduct[] {
	const nap = draft.staged.NAP;
	if (!nap) return [];
	// every code the catalogue holds, retired ones included: a retired plan is claimed, not missing
	const held = new Set(context.planCodes);
	const sold = new Map<string, number>();
	for (const row of nap.rows) {
		sold.set(row.contractTypeCode, (sold.get(row.contractTypeCode) ?? 0) + 1);
	}
	// `products` is already one entry per code, in the order the file first names them
	return nap.products
		.filter((product) => !held.has(product.contractTypeCode))
		.map((product) => ({
			...product,
			rowsInPull: sold.get(product.contractTypeCode) ?? 0,
		}));
}

/**
 * what Save sends before the files: every new agent and every new product the staged files name,
 * read against the context the screen has just re-read — a code some other import has claimed
 * since she staged the file is not sent again.
 */
export function chosen(
	draft: Draft,
	context: ImportContext,
): SaveChoicesPayload {
	const agents: ChosenAgent[] = newAgents(draft, context).map((agent) => ({
		agentCode: agent.agentCode,
		name: agent.name,
	}));
	// the row count is the list's own and `saveChoicesInput` is strict — a plan carrying one is
	// refused at the boundary rather than stripped, so it is dropped here
	const plans: NapProduct[] = newProducts(draft, context).map(
		({ contractTypeCode, fullName }) => ({ contractTypeCode, fullName }),
	);
	return { agents, plans };
}
