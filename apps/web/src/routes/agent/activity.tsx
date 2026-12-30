import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
	correctMyActivity,
	getMyHistory,
	removeMyActivity,
} from "@/activity/activity.functions";
import type {
	ActivityHistoryPage,
	HistoryEventDay,
} from "@/activity/activity-history.server";
import { getMyActivity } from "@/agent/agent.functions";
import {
	ActivityHistory,
	type EventCorrection,
} from "@/components/agent/activity-history";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";

export const Route = createFileRoute("/agent/activity")({
	head: () => ({ meta: [{ title: screenTitle("activity") }] }),
	// the challenges and the log's first page, which starts at today and walks back
	loader: () => getMyActivity(),
	component: AgentActivityPage,
});

/** one page Show earlier days added, and the cursor it was read with */
interface EarlierPage {
	/** kept, so a re-read after a write asks for the same span rather than a shifted one */
	cursor: string;
	page: ActivityHistoryPage;
}

function AgentActivityPage() {
	const loaded = Route.useLoaderData();
	const fetchPage = useServerFn(getMyHistory);
	const correct = useServerFn(correctMyActivity);
	const remove = useServerFn(removeMyActivity);
	const router = useRouter();
	// the loader holds the first page; the pages Show earlier days has added accumulate here
	const [earlier, setEarlier] = useState<EarlierPage[]>([]);

	const first = loaded.page;
	// the cursor belongs to the page at the foot of what is shown, and a null one there is the end
	// of the record rather than a page to fall back on
	const cursor = (earlier.at(-1)?.page ?? first)?.nextCursor ?? null;

	const readPage = async (before: string): Promise<EarlierPage | null> => {
		const next = await fetchPage({ data: { before } });
		const page = next?.page;
		// a null page is the seat with no agent code, which renders no press to reach this
		return page ? { cursor: before, page } : null;
	};

	const onShowEarlier = async () => {
		if (cursor === null) return;
		const next = await readPage(cursor);
		if (next !== null) setEarlier((shown) => [...shown, next]);
	};

	/**
	 * the list as the write left it, read back in place: the agent is looking at the line they
	 * pressed, somewhere down a long day. every page they asked for, not the loader's alone — the
	 * grace days can leave a correctable event on one of them, and its line would otherwise still
	 * read what the write replaced
	 */
	const reread = async () => {
		const [pages] = await Promise.all([
			Promise.all(earlier.map(({ cursor: before }) => readPage(before))),
			// sync: a plain invalidate resolves before the loader has re-read, and the component
			// reports the moment this returns
			router.invalidate({ sync: true }),
		]);
		setEarlier(pages.flatMap((page) => page ?? []));
	};

	/**
	 * one write's answer, the list it changed read back before the press reports it. both writes
	 * come through here, so neither can be the one that forgets the expired session
	 */
	const reported = async <Outcome extends { ok: boolean }>(
		call: Promise<Outcome>,
	): Promise<Outcome> => {
		const outcome = await whileSignedIn(call);
		// the write landed: a re-read failing after it is no part of what the press reports
		if (outcome.ok) await reread().catch(() => {});
		return outcome;
	};

	const onCorrect = async (correction: EventCorrection) =>
		reported(correct({ data: correction }));

	const onRemove = async (removal: { activityId: string }) =>
		reported(remove({ data: removal }));

	return (
		<ActivityHistory
			agentCode={loaded.agentCode}
			challengeLink={(challenge, props) => (
				<Link
					{...props}
					params={{ challengeId: challenge.id }}
					to="/agent/challenges/$challengeId"
				/>
			)}
			challenges={loaded.challenges}
			clientLink={(clientId, props) => (
				<Link {...props} params={{ clientId }} to="/agent/clients/$clientId" />
			)}
			days={first === null ? null : joinDays(first, earlier)}
			hasEarlier={cursor !== null}
			loggable={loaded.loggable}
			onCorrect={onCorrect}
			onRemove={onRemove}
			onShowEarlier={onShowEarlier}
			today={loaded.today}
		/>
	);
}

/**
 * every page loaded as one run of days, newest first. a page re-read after a write can end on the
 * day the page under it now starts with — a removal that empties a day pulls the next one up — and
 * one date drawn twice is two days claiming to be the same day
 */
function joinDays(
	first: ActivityHistoryPage,
	earlier: readonly EarlierPage[],
): HistoryEventDay[] {
	const shown: HistoryEventDay[] = [];
	const dates = new Set<string>();
	for (const day of [first, ...earlier.map((added) => added.page)].flatMap(
		(page) => page.days,
	)) {
		if (dates.has(day.date)) continue;
		dates.add(day.date);
		shown.push(day);
	}
	return shown;
}
