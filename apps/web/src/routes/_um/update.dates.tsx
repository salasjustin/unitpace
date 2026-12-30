import { createFileRoute } from "@tanstack/react-router";
import { SessionSchedule } from "@/components/recruit/session-schedule";
import { manilaDate } from "@/lib/manila-day";
import { getRecruitSessions } from "@/recruit/recruit-session.functions";
import { screenTitle } from "../-page-title";
import { useSessionActions } from "./-session-actions";

// the admin schedules a dated item's sitting and marks who came
export const Route = createFileRoute("/_um/update/dates")({
	head: () => ({ meta: [{ title: screenTitle("dates") }] }),
	loader: () => getRecruitSessions(),
	component: DatesPage,
});

function DatesPage() {
	const sessions = Route.useLoaderData();
	const actions = useSessionActions();
	return (
		<>
			<h1 className="sr-only">Exam & briefing dates</h1>
			<SessionSchedule sessions={sessions} today={manilaDate()} {...actions} />
		</>
	);
}
