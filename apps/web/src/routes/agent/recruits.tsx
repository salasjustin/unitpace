import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { RecruitsPage } from "@/components/agent/recruits-page";
import { manilaDate } from "@/lib/manila-day";
import {
	addMyRecruitByHand,
	getMyRecruits,
	logMyTableTop,
} from "@/recruit/recruit.functions";
import { pageTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";

export const Route = createFileRoute("/agent/recruits")({
	head: () => ({ meta: [{ title: pageTitle("Recruits") }] }),
	loader: async () => {
		const page = await getMyRecruits();
		if (!page) throw notFound();
		return page;
	},
	component: RecruitsRoute,
});

function RecruitsRoute() {
	// bound before the spread: inline, the props' type flows into the hook's `TSelected` and any shape passes
	const page = Route.useLoaderData();
	const router = useRouter();
	const add = useServerFn(addMyRecruitByHand);
	const logTableTop = useServerFn(logMyTableTop);
	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};
	// the page encodes the qr in the browser; split into this route's own chunk, the encoder ships
	// to agents opening this page and to no one else
	return (
		<RecruitsPage
			{...page}
			onAddRecruit={async (data) => reread(add({ data }))}
			onLogTableTop={async (data) => reread(logTableTop({ data }))}
			today={manilaDate()}
		/>
	);
}
