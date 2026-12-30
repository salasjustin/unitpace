import type { ReactElement, ReactNode } from "react";
import {
	longDayLabel,
	shortDayLabel,
	tenureLabel,
} from "@/components/agent/format";
import { cn } from "@/lib/utils";
import type { RosterLine } from "@/team/agent-detail.server";
import { CrumbTrail } from "./crumb-trail";
import { InactiveToggle, type SetInactive } from "./mark-inactive";
import { MemberAvatar, StatusChip, TeamRows } from "./team-rows";

export interface RosterOnlyAgentProps {
	line: RosterLine;
	/** the crumb back: the caller's own link element, so the anchor stays the router's and this stays router-free */
	backLink: ReactElement;
	/** manila yyyy-mm-dd: tenure reads off the appointment date against this */
	today: string;
	onOpenAgent: (agentCode: string) => void;
	/** *Mark inactive* / *Mark active*, as on the seated screen; without it neither press is drawn */
	onSetInactive?: SetInactive;
	/** who their directs fall under once they are tagged inactive */
	inactiveUpline?: { name: string } | null;
	className?: string;
}

// hairlines between the cells of a card, drawn by the grid's own ground showing through.
// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const hairlines = cn("grid gap-px bg-border");

/**
 * the detail screen for an agent pru's export names and no seat carries: the roster's own three
 * facts and where the invite lives. every seat fact — the month, the counters, the sign-in — is
 * absent rather than blank, because this agent has none of them
 */
export function RosterOnlyAgent({
	line,
	backLink,
	today,
	onOpenAgent,
	onSetInactive,
	inactiveUpline,
	className,
}: RosterOnlyAgentProps) {
	const { member, reportsTo, downline } = line;

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<CrumbTrail back={backLink} current={member.name} />

			<section className="flex flex-col gap-3 rounded-md bg-card px-5 py-4.5 shadow-(--ring-default)">
				<div className="flex flex-wrap items-center gap-3">
					<MemberAvatar name={member.name} size={32} />
					<span className="font-display text-h4">{member.name}</span>
					<span className="font-mono text-note font-bold text-muted-foreground">
						{member.agentCode}
					</span>
					<StatusChip
						inactive={member.inactiveSince !== null}
						status={member.status}
					/>
					{member.inactiveSince === null ? null : (
						<span className="text-caption font-regular text-muted-foreground">
							Inactive since {shortDayLabel(member.inactiveSince)}
						</span>
					)}
					{onSetInactive ? (
						<InactiveToggle
							className="sm:ml-auto"
							member={member}
							onSet={onSetInactive}
							upline={inactiveUpline ?? null}
						/>
					) : null}
				</div>
				<p className="text-subtle text-muted-foreground">
					Pru lists {member.name} as an agent in this unit, and nobody has
					invited them to the app yet. Send the invite from the Team screen,
					beside their name.
				</p>
			</section>

			<dl
				className={cn(
					hairlines,
					"grid-cols-2 overflow-hidden rounded-md shadow-(--ring-default) lg:grid-cols-4",
				)}
			>
				<Fact className="col-span-2" label="Reports to">
					{reportsTo === null ? (
						<span className="text-muted-foreground">Nobody above them</span>
					) : (
						<span className="flex min-w-0 items-center gap-2">
							<MemberAvatar name={reportsTo.name} />
							<span className="truncate">{reportsTo.name}</span>
						</span>
					)}
				</Fact>
				<Fact label="Manpower">{downline}</Fact>
				<Fact label="Joined">
					{member.joined === null ? (
						<span className="text-muted-foreground">No date recorded</span>
					) : (
						<span className="flex flex-wrap items-baseline gap-2">
							{longDayLabel(member.joined)}
							<span className="text-caption text-(--text-placeholder)">
								{tenureLabel(member.joined, today)}
							</span>
						</span>
					)}
				</Fact>
			</dl>

			{member.directs.length === 0 ? null : (
				<section className="flex flex-col gap-2">
					<h2 className="font-display text-h4">Direct agents</h2>
					<TeamRows
						empty="Nobody reports to them yet."
						label="Direct agents"
						onOpenAgent={onOpenAgent}
						rows={member.directs}
						today={today}
					/>
				</section>
			)}
		</div>
	);
}

// the seated screen draws the same cell; its own Fact is private to that file
function Fact({
	label,
	children,
	className,
}: {
	label: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("flex flex-col gap-1.5 bg-card px-5 py-4", className)}>
			<dt className="text-caption font-regular text-muted-foreground">
				{label}
			</dt>
			<dd className="text-control">{children}</dd>
		</div>
	);
}
