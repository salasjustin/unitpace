import * as z from "zod";
import type { Identified } from "@/carrier/identify";
import type { ReportType } from "@/carrier/report";
import type { StagedReads } from "./draft";
import {
	type CoverageSpread,
	coverageSpread,
	REPORTS_IN_ORDER,
} from "./dropped-files";
import { pairNeedsBothFiles } from "./format";

/**
 * what the staged set is checked for before Save, in two halves a caller must not mix up: the
 * blocking issues, which are the reason Save will not go, and the advisory finding, which Save
 * never waits for. the checks read `staged` alone — the file names beside it are the screen's.
 */

/** the read is the reader's own output, already checked column by column: presence is the input */
const stagedRead = z.custom<Identified>().optional();

/**
 * the blocking rules, and only those. each issue lands at the path of the report whose slot is
 * empty, which is the slot that draws the message
 */
const stagedPair = z
	.object({
		AGENT_LIST: stagedRead,
		NAP: stagedRead,
		POLICIES_ISSUED: stagedRead,
	})
	.superRefine((staged, ctx) => {
		// spec/import.md §Cross-check on NAP: the two are compared in the browser with both in hand,
		// so one of them alone leaves the check unrun rather than passed. neither staged is no issue —
		// there is no pair to speak of
		const nap = staged.NAP !== undefined;
		const issued = staged.POLICIES_ISSUED !== undefined;
		if (nap === issued) return;
		const missing: ReportType = nap ? "POLICIES_ISSUED" : "NAP";
		ctx.addIssue({
			code: "custom",
			path: [missing],
			message: pairNeedsBothFiles(missing),
		});
	});

const isReport = (key: PropertyKey | undefined): key is ReportType =>
	REPORTS_IN_ORDER.some((report) => report === key);

/** one message per report whose empty slot is refusing Save, under that report's own key */
export type BlockingIssues = Partial<Record<ReportType, string>>;

export interface DraftCheck {
	/** the reason Save will not go, keyed by the slot that draws it. empty is a draft Save can take */
	blocking: BlockingIssues;
	/** stated under Worth a look and never a refusal: what the staged windows have in common */
	advisory: CoverageSpread;
}

/**
 * the advisory half, over the same input as the schema and deliberately outside it: files pulled
 * over different windows is a statement about the exports, and a `safeParse` failing for one would
 * be refusing a draft nothing is wrong with
 */
export function coverageFinding(staged: StagedReads): CoverageSpread {
	// `stagedReads` wants a whole draft and orders for the imports; neither is anything to a window
	return coverageSpread(
		Object.values(staged).filter((read) => read !== undefined),
	);
}

/** everything the screen asks about a draft, in one call: what stops Save, and what is worth a look */
export function checkDraft(staged: StagedReads): DraftCheck {
	const blocking: BlockingIssues = {};
	const parsed = stagedPair.safeParse(staged);
	if (!parsed.success) {
		for (const issue of parsed.error.issues) {
			// every issue this schema raises is keyed to a report; the path is typed wider than that
			const [key] = issue.path;
			if (isReport(key)) blocking[key] = issue.message;
		}
	}
	return { blocking, advisory: coverageFinding(staged) };
}
