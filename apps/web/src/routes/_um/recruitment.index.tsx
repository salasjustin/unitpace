import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AddRecruit } from "@/components/recruit/add-recruit";
import { RecruitList } from "@/components/recruit/recruit-list";
import { AgentFilter } from "@/components/um/agent-filter";
import { RecruitmentActivityScreen } from "@/components/um/recruitment-activity-screen";
import { getRecruitmentPage } from "@/home/activities.functions";
import { manilaDate } from "@/lib/manila-day";
import { monthOf } from "@/lib/manila-month";
import { addRecruitByHand } from "@/recruit/recruit-record.functions";
import { screenTitle } from "../-page-title";
import { whileSignedIn } from "../-signed-in";
import { recruitmentSearch } from "./-search";

// the recruitment funnel over its month, then every recruit who signed up, each opening their page;
// both narrowed to one agent's recruits when the filter names one
export const Route = createFileRoute("/_um/recruitment/")({
	head: () => ({ meta: [{ title: screenTitle("recruitment") }] }),
	validateSearch: recruitmentSearch,
	loaderDeps: ({ search: { recruitMonth, agent } }) => ({
		recruitMonth,
		agent,
	}),
	loader: ({ deps }) => getRecruitmentPage({ data: deps }),
	component: RecruitmentPage,
});

function RecruitmentPage() {
	const page = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const add = useServerFn(addRecruitByHand);

	return (
		<section className="flex flex-col gap-4">
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Recruitment</h1>
			<RecruitmentActivityScreen
				filter={
					<AgentFilter
						choices={page.choices}
						onChange={(code) =>
							navigate({
								search: (prev) => ({ ...prev, agent: code ?? undefined }),
							})
						}
						value={page.agent}
					/>
				}
				onRecruitMonth={(month) =>
					navigate({
						// the current month is the address with no month on it
						search: {
							recruitMonth: month === monthOf(page.date) ? undefined : month,
							// a code the unit never carried was read as the whole unit, so it goes
							agent: page.agent ?? undefined,
						},
					})
				}
				recruitment={page}
			/>
			<section
				aria-labelledby="recruits-heading"
				className="flex flex-col gap-4"
			>
				<h2 className="font-display text-h4" id="recruits-heading">
					Recruits
				</h2>
				<RecruitList
					action={
						<AddRecruit
							agents={page.choices}
							onAdd={async (data) => {
								const outcome = await whileSignedIn(add({ data }));
								if (outcome.ok) await router.invalidate();
								return outcome;
							}}
						/>
					}
					recruitLink={(recruit) => (
						<Link
							params={{ recruitId: recruit.id }}
							to="/recruitment/$recruitId"
						>
							{recruit.name}
						</Link>
					)}
					recruits={page.recruits}
					// narrowed, every row names the same inviter
					showInviter={page.agent === null}
					today={manilaDate()}
				/>
			</section>
		</section>
	);
}
