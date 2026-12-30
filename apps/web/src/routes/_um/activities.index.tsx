import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
	addCatalogueActivity,
	addCatalogueCategory,
	addCatalogueVariant,
	deleteCatalogueActivity,
	deleteCatalogueVariant,
	getComposedCatalogue,
	renameCatalogueActivity,
	renameCatalogueVariant,
} from "@/activity/compose-catalogue.functions";
import { AgentFilter } from "@/components/um/agent-filter";
import { CatalogueComposer } from "@/components/um/catalogue-composer";
import { UnitEventsScreen } from "@/components/um/unit-events-screen";
import { getUnitEventsPage } from "@/home/activities.functions";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";
import { unitEventsSearch } from "./-search";
import { useUnitEventActions } from "./-unit-event-actions";

// the unit's own catalogue, composed here, with the unit events section under its cards; the agent
// filter narrows the events alone, since the catalogue is the unit's whatever agent is named
export const Route = createFileRoute("/_um/activities/")({
	head: () => ({ meta: [{ title: screenTitle("activities") }] }),
	validateSearch: unitEventsSearch,
	loaderDeps: ({ search: { agent } }) => ({ agent }),
	loader: async ({ deps }) => {
		const [catalogue, unitEvents] = await Promise.all([
			getComposedCatalogue(),
			getUnitEventsPage({ data: deps }),
		]);
		return { catalogue, unitEvents };
	},
	component: ActivitiesPage,
});

function ActivitiesPage() {
	const { catalogue, unitEvents } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const unitEventActions = useUnitEventActions();
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the form as a refusal the um can only stare at
	const addCategory = useServerFn(addCatalogueCategory);
	const addActivity = useServerFn(addCatalogueActivity);
	const renameActivity = useServerFn(renameCatalogueActivity);
	const deleteActivity = useServerFn(deleteCatalogueActivity);
	const addVariant = useServerFn(addCatalogueVariant);
	const renameVariant = useServerFn(renameCatalogueVariant);
	const deleteVariant = useServerFn(deleteCatalogueVariant);

	// the screen words every refusal itself and keeps what she typed, so only a write that landed
	// re-reads. invalidate is awaited, so the answer she reads is already the catalogue she has
	const wrote = async <Result extends { ok: boolean }>(
		run: () => Promise<Result>,
	): Promise<Result> => {
		const result = await whileSignedIn(run());
		if (result.ok) await router.invalidate();
		return result;
	};

	return (
		<CatalogueComposer
			below={
				<UnitEventsScreen
					filter={
						<AgentFilter
							choices={unitEvents.choices}
							onChange={(code) =>
								navigate({ search: { agent: code ?? undefined } })
							}
							value={unitEvents.agent}
						/>
					}
					unitEvents={unitEvents}
					{...unitEventActions}
				/>
			}
			categories={catalogue}
			categoriesLink={({ className, children }) => (
				<Link className={className} to="/activities/categories">
					{children}
				</Link>
			)}
			onAddActivity={(data) => wrote(() => addActivity({ data }))}
			onAddCategory={(data) => wrote(() => addCategory({ data }))}
			onAddVariant={(data) => wrote(() => addVariant({ data }))}
			onDeleteActivity={(data) => wrote(() => deleteActivity({ data }))}
			onDeleteVariant={(data) => wrote(() => deleteVariant({ data }))}
			onRenameActivity={(data) => wrote(() => renameActivity({ data }))}
			onRenameVariant={(data) => wrote(() => renameVariant({ data }))}
		/>
	);
}
