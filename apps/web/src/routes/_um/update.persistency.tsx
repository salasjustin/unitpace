import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
	getPersistencyMonth,
	savePersistency,
} from "@/carrier/persistency.functions";
import { PersistencyCard } from "@/components/import/persistency-card";
import { screenTitle } from "../-page-title";

export const Route = createFileRoute("/_um/update/persistency")({
	head: () => ({ meta: [{ title: screenTitle("persistency") }] }),
	loader: () => getPersistencyMonth(),
	// a reload in place only when invalidated: the router's default treats a same-href load, such as
	// the save's layout-only invalidate, as a stale reload of every match
	shouldReload: ({ cause }) => (cause === "stay" ? false : undefined),
	component: PersistencyPage,
});

function PersistencyPage() {
	const persistency = Route.useLoaderData();
	const router = useRouter();
	const readPersistency = useServerFn(getPersistencyMonth);
	const writePersistency = useServerFn(savePersistency);
	// the month on screen is the route's, not the card's: a pick is a fresh read, and the card draws
	// whichever month comes back
	const [shown, setShown] = useState(persistency.month);
	const [picking, setPicking] = useState(false);

	const showMonth = async (month: string) => {
		const read = await readPersistency({ data: { month } });
		// an expired session is answered by `useServerFn` with a navigation, not with a month
		if (read) setShown(read.month);
	};

	return (
		<>
			<h1 className="sr-only">Persistency</h1>
			<PersistencyCard
				month={shown}
				months={persistency.months}
				onPickMonth={(month) => {
					setPicking(true);
					showMonth(month)
						// nothing to draw: the picker snaps back to the month still on screen, which is
						// the refusal
						.catch(() => {})
						// a read that never lands must not leave the card held with no way back
						.finally(() => setPicking(false));
				}}
				onSave={async (entries) => {
					// uncaught: a write the card cannot confirm is the refusal it draws
					await writePersistency({ data: { month: shown.month, entries } });
					// re-read the month on screen, which `router.invalidate()` can't do: the card draws
					// `shown`, which a fresh loader read leaves as it was. and its own failure stays out
					// of what the save reports
					await showMonth(shown.month).catch(() => {});
					// the um layout's context carries the persistency (!)'s count, so only its match is
					// invalidated; unawaited, so the card confirms the save without waiting on the reload
					void router.invalidate({
						filter: (match) => match.routeId === "/_um",
					});
				}}
				pending={picking}
			/>
		</>
	);
}
