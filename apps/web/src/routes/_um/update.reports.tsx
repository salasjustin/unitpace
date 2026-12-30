import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { identify } from "@/carrier/identify";
import {
	importAgentListPull,
	importNapPull,
	importPoliciesIssuedPull,
	saveImportChoices,
} from "@/carrier/import.functions";
import { getImportContext } from "@/carrier/import-context.functions";
import { readWorkbook } from "@/carrier/read-workbook";
import { UpdatePanel } from "@/components/import/update-panel";
import { findMember } from "@/team/members";
import { getUnitTeam } from "@/team/team.functions";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";

// the roster, not the book: the codes a pull names are matched to seats here, and the figures the
// files write are read on the screens that show them
export const Route = createFileRoute("/_um/update/reports")({
	head: () => ({ meta: [{ title: screenTitle("reports") }] }),
	// what the app already holds rides along: every new agent and every new plan the draft names is
	// read against it, and no read waits on another
	loader: async () => {
		const [team, context] = await Promise.all([
			getUnitTeam(),
			getImportContext(),
		]);
		return { team, context };
	},
	component: ReportsPage,
});

function ReportsPage() {
	const { team, context } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the panel as a file that simply failed to send
	const saveChoices = useServerFn(saveImportChoices);
	const importNap = useServerFn(importNapPull);
	const importAgentList = useServerFn(importAgentListPull);
	const importPoliciesIssued = useServerFn(importPoliciesIssuedPull);

	return (
		<>
			<h1 className="sr-only">Reports</h1>
			<UpdatePanel
				agentName={(agentCode) =>
					// the um heads the unit rather than sitting in it, so her own code is off the table
					team.manager?.agentCode === agentCode
						? team.manager.name
						: findMember(team.directs, agentCode)?.name
				}
				// pass-through, all four: a `.then(invalidate)` on any of them would re-read `context`
				// under a Save still in flight. the press refreshes once, below, through `onSaved`
				calls={{
					importAgentList: (data) => whileSignedIn(importAgentList({ data })),
					importNap: (data) => whileSignedIn(importNap({ data })),
					importPoliciesIssued: (data) =>
						whileSignedIn(importPoliciesIssued({ data })),
					saveChoices: (data) => whileSignedIn(saveChoices({ data })),
				}}
				context={context}
				onAddPlan={(product) =>
					navigate({
						to: "/plans",
						search: {
							plan: product.contractTypeCode,
							planName: product.fullName,
						},
					})
				}
				onOpenTeam={(agentCode) =>
					navigate({ to: "/team", search: { seat: agentCode } })
				}
				// uncaught on purpose: a file the parser cannot open at all rejects, which is how the
				// panel tells one apart from a workbook it read and found nothing it wanted in
				onRead={async (file) => identify(await readWorkbook(file))}
				onSaved={() => router.invalidate()}
			/>
		</>
	);
}
