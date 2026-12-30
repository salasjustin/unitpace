import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { RecruitDetail } from "@/components/recruit/recruit-detail";
import { manilaDate } from "@/lib/manila-day";
import { getRecruit } from "@/recruit/recruit-record.functions";
import { pageTitle } from "../-page-title";
import { NoRecruit } from "./-no-recruit";
import { useRecruitActions } from "./-recruit-actions";

// a recruit's page: the admin and the um tick their journey, name their route and type their code
export const Route = createFileRoute("/_um/recruitment/$recruitId")({
	loader: async ({ params }) => {
		const page = await getRecruit({ data: { recruitId: params.recruitId } });
		if (page === null) throw notFound();
		return page;
	},
	// after the loader, or loaderData reads as never while its type is still being inferred
	head: ({ loaderData }) => ({
		meta: [{ title: pageTitle(loaderData?.name ?? "Recruitment") }],
	}),
	notFoundComponent: NoRecruit,
	component: RecruitScreen,
});

function RecruitScreen() {
	const { sameAs, ...recruit } = Route.useLoaderData();
	const actions = useRecruitActions();
	return (
		<RecruitDetail
			backLink={<Link to="/recruitment">Recruitment</Link>}
			// typed dates and opened groups are one recruit's; another recruit's page starts fresh
			key={recruit.id}
			recruit={recruit}
			sameAs={sameAs}
			today={manilaDate()}
			{...actions}
		/>
	);
}
