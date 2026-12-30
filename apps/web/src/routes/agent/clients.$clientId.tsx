import { createFileRoute, notFound } from "@tanstack/react-router";
import { getMyClient } from "@/clients/clients.functions";
import { ClientDetail } from "@/components/agent/client-detail";
import { manilaDate } from "@/lib/manila-day";
import { screenTitle } from "../-page-title";
import { useClientActions } from "./-client-actions";

export const Route = createFileRoute("/agent/clients/$clientId")({
	// the alias stays off the browser tab: it is the agent's own word for a person, on their screen
	head: () => ({ meta: [{ title: screenTitle("clients") }] }),
	loader: async ({ params }) => {
		const page = await getMyClient({ data: { clientId: params.clientId } });
		// the read is the owner's own, so another agent's client and a deleted one are one answer
		if (page === null) throw notFound();
		return page;
	},
	component: AgentClientRoute,
});

function AgentClientRoute() {
	const client = Route.useLoaderData();
	const actions = useClientActions(client.id);

	return <ClientDetail client={client} today={manilaDate()} {...actions} />;
}
