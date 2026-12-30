import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
	deleteCatalogueCategory,
	getComposedCatalogue,
	renameCatalogueCategory,
} from "@/activity/compose-catalogue.functions";
import { CategoryManager } from "@/components/um/category-manager";
import { pageTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";

// beneath Activities rather than in the nav, so its tab is named here
export const Route = createFileRoute("/_um/activities/categories")({
	head: () => ({ meta: [{ title: pageTitle("Categories") }] }),
	loader: () => getComposedCatalogue(),
	component: CategoriesPage,
});

function CategoriesPage() {
	const categories = Route.useLoaderData();
	const router = useRouter();
	// through the router, as on Activities: a dead session's redirect lands instead of reading as a refusal
	const renameCategory = useServerFn(renameCatalogueCategory);
	const deleteCategory = useServerFn(deleteCatalogueCategory);

	// only a write that landed re-reads; a refusal is worded by the screen over what she typed
	const wrote = async <Result extends { ok: boolean }>(
		run: () => Promise<Result>,
	): Promise<Result> => {
		const result = await whileSignedIn(run());
		if (result.ok) await router.invalidate();
		return result;
	};

	return (
		<CategoryManager
			backLink={<Link to="/activities">Activities</Link>}
			categories={categories}
			onDeleteCategory={(data) => wrote(() => deleteCategory({ data }))}
			onRenameCategory={(data) => wrote(() => renameCategory({ data }))}
		/>
	);
}
