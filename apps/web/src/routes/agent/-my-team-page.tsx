import { MyTeamView } from "@/components/um/my-team";
import type { MyTeam } from "@/team/my-team.server";

export interface MyTeamPageProps {
	/** null for a seat that heads no line of the unit: the um, or a seat carrying no agent code */
	team: MyTeam | null;
	/** manila yyyy-mm-dd */
	today: string;
}

export function MyTeamPage({ team, today }: MyTeamPageProps) {
	if (team === null)
		return (
			<section className="flex flex-col gap-4">
				{/* only a leader's nav names this screen, and no guard refuses the url: the um and a
				    seat carrying no agent code head no line of the unit and land here */}
				<h1 className="font-display text-h2">My team</h1>
				<p className="text-ui text-muted-foreground">
					Nobody reports to you yet.
				</p>
			</section>
		);

	// a name opens nothing: agent detail is the um's screen, and this one is view only
	return <MyTeamView team={team} today={today} onOpenAgent={() => {}} />;
}
