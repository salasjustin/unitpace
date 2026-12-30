import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import {
	adjustMyApproaches,
	logMyActivity,
} from "@/activity/activity.functions";
import type { ApproachDeltas } from "@/activity/funnels";
import { getHome } from "@/agent/agent.functions";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { startMyClient } from "@/clients/clients.functions";
import { AgentHome } from "@/components/agent/agent-home";
import { DayLockedError } from "@/components/agent/day-locked";
import { shortDateLineLabel } from "@/components/agent/format";
import type {
	LogActivityEntry,
	LogOutcome,
} from "@/components/agent/log-activity-sheet";
import type {
	ScheduleDraft,
	ScheduleOutcome,
} from "@/components/agent/schedule-appointment-sheet";
import { screenTitle } from "../-page-title";

export const Route = createFileRoute("/agent/")({
	head: () => ({ meta: [{ title: screenTitle("home") }] }),
	loader: () => getHome(),
	component: AgentHomePage,
});

// the counter flushes on pagehide, and the browser cancels a plain request the page unloads under
const sendingThroughUnload: typeof fetch = (input, init) =>
	fetch(input, { ...init, keepalive: true });

function AgentHomePage() {
	const loaded = Route.useLoaderData();
	const adjust = useServerFn(adjustMyApproaches);
	const log = useServerFn(logMyActivity);
	const start = useServerFn(startMyClient);
	const router = useRouter();
	const navigate = Route.useNavigate();
	// the day as the last write stored it, over the loader's answer until the next load replaces both
	const [written, setWritten] = useState<ApproachDay | null>(null);
	const [readOver, setReadOver] = useState(loaded);
	if (readOver !== loaded) {
		setReadOver(loaded);
		setWritten(null);
	}
	const today = written ?? loaded.today;

	const onAdjust = async (deltas: ApproachDeltas) => {
		if (!today) throw new Error("no day to count against");
		// the day the screen loaded against, never a fresh clock read: the taps belong to the day
		// they were made on, whichever day the clock has since moved to
		const outcome = await adjust({
			data: { date: today.date, deltas },
			fetch: sendingThroughUnload,
		});
		// an expired session is answered by `useServerFn` with a navigation, not with a day
		if (!outcome) return;
		// the screen's contract is a rejection; a refusal arrives as an ordinary resolved value.
		// a month nobody reopens is typed, since the counter locks on it and retries everything else
		if (!outcome.ok)
			throw outcome.reason === "month_closed"
				? new DayLockedError()
				: new Error(outcome.reason);
		// the write answers the day as the table now holds it, so nothing else is read back
		setWritten({ date: today.date, approaches: outcome.approaches });
	};

	/**
	 * a create whose record lives on another screen goes there and says so. started rather than
	 * awaited: the sheet closes on the ok it is handed, before home unmounts under it. held pages
	 * are dropped on both sides of the move — the destination read before it draws, home read again
	 * on the way back rather than drawn as the write found it
	 */
	const goToRecord = (go: () => Promise<void>, said: string): { ok: true } => {
		router.clearCache();
		void go().then(() => {
			router.clearCache();
			toast.success(said);
		});
		return { ok: true };
	};

	const onLog = async (entry: LogActivityEntry): Promise<LogOutcome> => {
		const outcome = await log({ data: entry });
		// an expired session is answered by `useServerFn` with a navigation, not with a write, and
		// sign-in is already where the screen went — there is nobody left to word a refusal to
		if (!outcome) return { ok: true };
		if (outcome.ok) {
			const logged = loaded.loggable
				.flatMap((category) => category.activities)
				.find((activity) => activity.id === entry.activityTypeId);
			return goToRecord(
				() => navigate({ to: "/agent/activity" }),
				logged ? `${logged.name} logged.` : "Logged.",
			);
		}
		if (outcome.reason === "month_closed")
			return { ok: false, problem: "closed_month" };
		if (outcome.reason === "future_day")
			return { ok: false, problem: "future_day" };
		return { ok: false, problem: "unavailable" };
	};

	const onSchedule = async (draft: ScheduleDraft): Promise<ScheduleOutcome> => {
		const outcome = await start({ data: draft });
		// as on a logged activity: an expired session is answered with a navigation, and sign-in is
		// already where the screen went — there is nobody left to word a refusal to
		if (!outcome) return { ok: true };
		if (!outcome.ok) return { ok: false, problem: "unavailable" };
		const on = draft.scheduledOn
			? ` on ${shortDateLineLabel(draft.scheduledOn)}`
			: "";
		return goToRecord(
			() =>
				navigate({
					to: "/agent/clients/$clientId",
					params: { clientId: outcome.id },
				}),
			`Appointment set with “${draft.alias}”${on}.`,
		);
	};

	return (
		<AgentHome
			helpers={loaded.helpers}
			loggable={loaded.loggable}
			onAdjust={onAdjust}
			onLog={onLog}
			onSchedule={onSchedule}
			occupations={loaded.occupations}
			today={today}
		/>
	);
}
