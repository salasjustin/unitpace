import { createFileRoute } from "@tanstack/react-router";
import { JourneyRequirements } from "@/components/recruit/journey-requirements";
import { getJourney } from "@/recruit/journey.functions";
import { screenTitle } from "../-page-title";
import { useJourneyActions } from "./-journey-actions";

// the admin composes the journey every recruit walks
export const Route = createFileRoute("/_um/update/requirements")({
	head: () => ({ meta: [{ title: screenTitle("requirements") }] }),
	loader: () => getJourney(),
	component: RequirementsPage,
});

function RequirementsPage() {
	const journey = Route.useLoaderData();
	const actions = useJourneyActions();
	return (
		<>
			<h1 className="sr-only">Recruit requirements</h1>
			<JourneyRequirements journey={journey} {...actions} />
		</>
	);
}
