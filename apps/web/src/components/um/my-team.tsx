import { EyeIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { TeamMember } from "@/team/members";
import type { MyTeam } from "@/team/my-team.server";
import { type Layout, LayoutSwitch } from "./segmented-switch";
import { StatusChip, TeamRows } from "./team-rows";
import { TeamTree } from "./team-tree";

export interface MyTeamViewProps {
	team: MyTeam;
	/** manila yyyy-mm-dd: tenure reads off the joined date against this */
	today: string;
	onOpenAgent: (agentCode: string) => void;
	className?: string;
}

/** a leader's own subtree, read only (spec/product.md §4, Leader: My team) */
export function MyTeamView({
	team,
	today,
	onOpenAgent,
	className,
}: MyTeamViewProps) {
	const [layout, setLayout] = useState<Layout>("table");
	const { me, downline } = team;

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<div className="flex flex-col gap-1.5">
				{/* the one screen the phone tab bar doesn't name: a leader reaches it from the row the
				    nav parks on Profile, and the agent nav has no My team item at all */}
				<h1 className="font-display text-h2">My team</h1>
				<p className="flex flex-wrap items-center gap-2.5 text-subtle text-muted-foreground">
					<span>{peopleUnderYou(downline)}</span>{" "}
					<span className="flex items-center gap-1.5 text-caption">
						<EyeIcon aria-hidden="true" className="size-3.5" />
						View only
					</span>
				</p>
			</div>

			<FlatTeamList className="lg:hidden" rows={me.directs} />

			{/* the switch and what it chooses between are the desktop's; §4 gives a phone the list alone */}
			<div className="hidden flex-col gap-6 lg:flex">
				<LayoutSwitch className="ml-auto" onChange={setLayout} value={layout} />

				{layout === "tree" ? (
					<TeamTree
						empty={NOBODY_UNDER_YOU}
						onOpenAgent={onOpenAgent}
						root={{ name: me.name, note: "You" }}
						rows={me.directs}
					/>
				) : (
					<TeamRows
						empty={NOBODY_UNDER_YOU}
						label="Your team"
						onOpenAgent={onOpenAgent}
						rows={me.directs}
						today={today}
					/>
				)}
			</div>
		</div>
	);
}

const NOBODY_UNDER_YOU = "Nobody reports to you yet.";

const peopleUnderYou = (downline: number) =>
	downline === 1 ? "1 person under you" : `${downline} people under you`;

/**
 * everyone under the leader at any depth, name · code · status, read only (spec/product.md §4,
 * *Phone: flat list*). the depth the table carries in its indents and its manpower counts is the one
 * thing a phone can't draw, so the rows arrive already flattened
 */
function FlatTeamList({
	rows,
	className,
}: {
	rows: TeamMember[];
	className?: string;
}) {
	const members = flatten(rows);

	return (
		<div className={cn("overflow-hidden rounded-md bg-card frame", className)}>
			{members.length === 0 ? (
				<p className="px-5 py-3 text-subtle text-muted-foreground">
					{NOBODY_UNDER_YOU}
				</p>
			) : (
				<ul aria-label="Your team">
					{members.map((member) => (
						<li
							className="flex items-center justify-between gap-3 px-5 py-3 not-last:shadow-(--divider-bottom)"
							key={member.id}
						>
							<span className="flex min-w-0 flex-col">
								<span className="truncate text-ui">{member.name}</span>
								<span className="font-mono text-note text-muted-foreground">
									{member.agentCode}
								</span>
							</span>
							<StatusChip status={member.status} />
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/** the subtree in the order the tree reads it: each person, then everyone under them */
const flatten = (members: TeamMember[]): TeamMember[] =>
	members.flatMap((member) => [member, ...flatten(member.directs)]);
