import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { PlansTable } from "@/components/um/plans-table";
import {
	addUnitPlan,
	getPlans,
	restoreUnitPlan,
	retireUnitPlan,
	saveUnitPlan,
} from "@/plans/plans.functions";
import { screenTitle } from "../-page-title";
import { plansSearch } from "./-search";

export const Route = createFileRoute("/_um/plans")({
	head: () => ({ meta: [{ title: screenTitle("plans") }] }),
	validateSearch: plansSearch,
	loader: () => getPlans(),
	component: PlansPage,
});

// no heading here: the table draws *Plans* with *Add a plan* on the same row, as the canvas does
function PlansPage() {
	const plans = Route.useLoaderData();
	const { plan, planName } = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the dialog as a refusal the um can only stare at
	const add = useServerFn(addUnitPlan);
	const save = useServerFn(saveUnitPlan);
	const retire = useServerFn(retireUnitPlan);
	const restore = useServerFn(restoreUnitPlan);

	// both or neither: Update sends the contract type code and the carrier's name together, and the
	// table decides from the code whether that opens an edit or a prefilled add
	const opening =
		plan && planName ? { napCode: plan, fullName: planName } : null;

	// no catches: the dialog draws a rejection and keeps what she typed, and invalidate re-reads
	// without remounting, so the row she pressed is still the row that reports
	return (
		<PlansTable
			onAddPlan={async (values) => {
				await add({ data: values });
				await router.invalidate();
			}}
			// replace: the handover is a step back through, not a place to return to
			onOpeningHandled={() =>
				navigate({ to: "/plans", search: {}, replace: true })
			}
			onRestorePlan={async (napCode) => {
				await restore({ data: { napCode } });
				await router.invalidate();
			}}
			onRetirePlan={async (napCode) => {
				await retire({ data: { napCode } });
				await router.invalidate();
			}}
			onSavePlan={async (napCode, values) => {
				await save({ data: { napCode, values } });
				await router.invalidate();
			}}
			opening={opening}
			plans={plans}
		/>
	);
}
