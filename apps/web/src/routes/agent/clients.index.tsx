import { createFileRoute } from "@tanstack/react-router";
import { getMyClients } from "@/clients/clients.functions";
import { ClientList } from "@/components/agent/client-list";
import { screenTitle } from "../-page-title";
import { clientsSearch } from "./-search";

export const Route = createFileRoute("/agent/clients/")({
	head: () => ({ meta: [{ title: screenTitle("clients") }] }),
	validateSearch: clientsSearch,
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => getMyClients({ data: deps }),
	component: AgentClientsRoute,
});

function AgentClientsRoute() {
	const { clients, challenges, filter } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	return (
		<ClientList
			challenges={challenges}
			clients={clients}
			filter={filter}
			onChallenge={(challenge) =>
				void navigate({ search: challenge === null ? {} : { challenge } })
			}
		/>
	);
}
