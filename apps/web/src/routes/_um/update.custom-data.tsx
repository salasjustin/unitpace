import { createFileRoute } from "@tanstack/react-router";
import { getOccupationSweep } from "@/activity/occupation-sweep.functions";
import { OccupationSweepScreen } from "@/components/um/occupation-sweep";
import { screenTitle } from "../-page-title";
import { useOccupationActions } from "./-occupation-actions";

// what agents typed under *Other*, answered here rather than in the composer: a sweep of n values
// each carrying three answers is a screen, not a card
export const Route = createFileRoute("/_um/update/custom-data")({
	head: () => ({ meta: [{ title: screenTitle("custom-data") }] }),
	loader: () => getOccupationSweep(),
	component: CustomDataPage,
});

function CustomDataPage() {
	const sweep = Route.useLoaderData();
	const actions = useOccupationActions();
	return <OccupationSweepScreen sweep={sweep} {...actions} />;
}
