import { type Ref, useId } from "react";
import {
	agentCount,
	longDayLabel,
	tenureLabel,
} from "@/components/agent/format";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { TeamMember } from "@/team/members";
import type { TagPhase } from "./mark-inactive";
import { MemberAvatar } from "./team-rows";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3");
const press = cn(
	"relative text-note font-medium outline-none after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:shadow-(--ring-focus)",
);

export interface InactiveListProps {
	/** the Inactive list's members, newest tag first */
	members: TeamMember[];
	/** manila yyyy-mm-dd: tenure is read off the joined date against this */
	today: string;
	onOpenAgent: (agentCode: string) => void;
	onMarkActive: (member: TeamMember) => void;
	/** the Mark active write: every press held while one is in flight, a refusal kept for its row */
	phase: TagPhase;
	/** focus lands here once a tag has moved a row on or off the list */
	headingRef?: Ref<HTMLHeadingElement>;
	className?: string;
}

/**
 * the agents the um has tagged inactive, below the active tree: a table from md, one stacked row
 * each below it. each row's one press takes the tag off
 */
export function InactiveList({
	members,
	today,
	onOpenAgent,
	onMarkActive,
	phase,
	headingRef,
	className,
}: InactiveListProps) {
	const idPrefix = useId();
	// both layouts are in the document, one hidden by a breakpoint, so each needs its own id
	const refusalId = (member: TeamMember, layout: "table" | "stack") =>
		`${idPrefix}-${layout}-${member.agentCode}`;
	const refusalOf = (member: TeamMember) =>
		phase.kind === "refused" && phase.agentCode === member.agentCode
			? phase.message
			: null;
	const pressFor = (member: TeamMember, layout: "table" | "stack") => (
		<MarkActivePress
			member={member}
			onMarkActive={onMarkActive}
			phase={phase}
			refusalId={refusalId(member, layout)}
			refused={refusalOf(member) !== null}
		/>
	);
	const refusalFor = (member: TeamMember, layout: "table" | "stack") => {
		const refusal = refusalOf(member);
		return refusal === null ? null : (
			<span
				className="text-note text-destructive"
				id={refusalId(member, layout)}
				role="alert"
			>
				{refusal}
			</span>
		);
	};
	return (
		<section
			aria-labelledby="inactive-heading"
			className={cn("flex flex-col gap-2", className)}
		>
			<div className="flex items-baseline gap-3">
				<h2
					className="font-display text-h4 outline-none"
					id="inactive-heading"
					ref={headingRef}
					tabIndex={-1}
				>
					Inactive
				</h2>
				<span className="text-note text-(--slate-600)">
					{agentCount(members.length)}
				</span>
			</div>
			<div className="relative hidden overflow-hidden rounded-md bg-card frame md:block">
				<Table aria-label="Inactive agents" className="table-fixed">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={cn(headCell, "w-1/4")}>Name</TableHead>
							<TableHead className={headCell}>Agent code</TableHead>
							<TableHead className={headCell}>Joined</TableHead>
							<TableHead className={headCell}>Inactive since</TableHead>
							<TableHead className={headCell}>
								<span className="sr-only">Actions</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{members.map((member) => (
							<TableRow key={member.id}>
								<TableCell className={cn(cell, "text-ui whitespace-normal")}>
									<span className="flex items-center gap-2">
										<MemberAvatar name={member.name} />
										<NameButton member={member} onOpenAgent={onOpenAgent} />
									</span>
								</TableCell>
								<TableCell
									className={cn(cell, "font-mono text-note font-bold")}
								>
									{member.agentCode}
								</TableCell>
								<TableCell
									className={cn(
										cell,
										"text-subtle whitespace-normal text-(--slate-600)",
									)}
								>
									<Joined member={member} today={today} />
								</TableCell>
								<TableCell
									className={cn(cell, "text-subtle text-(--slate-600)")}
								>
									{member.inactiveSince === null
										? null
										: longDayLabel(member.inactiveSince)}
								</TableCell>
								<TableCell className={cn(cell, "text-right whitespace-normal")}>
									<span className="flex flex-col items-end gap-1">
										{pressFor(member, "table")}
										{refusalFor(member, "table")}
									</span>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
			<ul
				aria-label="Inactive agents"
				className="overflow-hidden rounded-md bg-card frame md:hidden"
			>
				{members.map((member) => (
					<li
						className="flex flex-col gap-1 px-5 py-3 not-last:shadow-(--divider-bottom)"
						key={member.id}
					>
						<div className="flex items-start justify-between gap-3">
							<span className="flex items-start gap-2 text-ui">
								<MemberAvatar name={member.name} />
								<NameButton member={member} onOpenAgent={onOpenAgent} />
							</span>
							{pressFor(member, "stack")}
						</div>
						<dl className="flex flex-col gap-0.5 pl-7 text-caption text-(--slate-600)">
							<div className="flex flex-wrap gap-x-3">
								<dt className="sr-only">Agent code</dt>
								<dd className="font-mono font-bold text-foreground">
									{member.agentCode}
								</dd>
								<dt className="sr-only">Joined</dt>
								<dd>
									{member.joined === null
										? "No join date"
										: `Joined ${longDayLabel(member.joined)}`}
								</dd>
							</div>
							{member.inactiveSince === null ? null : (
								<div>
									<dt className="sr-only">Inactive since</dt>
									<dd>Inactive since {longDayLabel(member.inactiveSince)}</dd>
								</div>
							)}
						</dl>
						{refusalFor(member, "stack")}
					</li>
				))}
			</ul>
		</section>
	);
}

/** held, not disabled, while a write is in flight: a disabled press drops the focus it holds */
function MarkActivePress({
	member,
	phase,
	onMarkActive,
	refusalId,
	refused,
}: {
	member: TeamMember;
	phase: TagPhase;
	onMarkActive: (member: TeamMember) => void;
	refusalId: string;
	refused: boolean;
}) {
	const held = phase.kind === "acting";
	const mine = held && phase.agentCode === member.agentCode;
	return (
		<button
			aria-busy={mine}
			aria-describedby={refused ? refusalId : undefined}
			aria-disabled={held}
			className={cn(
				press,
				"shrink-0",
				held && !mine && "opacity-(--overlay-disabled)",
			)}
			onClick={() => {
				if (!held) onMarkActive(member);
			}}
			type="button"
		>
			{mine ? "Marking…" : "Mark active"}{" "}
			<span className="sr-only">{member.name}</span>
		</button>
	);
}

function NameButton({
	member,
	onOpenAgent,
}: {
	member: TeamMember;
	onOpenAgent: (agentCode: string) => void;
}) {
	return (
		<button
			className="text-left hover:text-(--slate-600)"
			onClick={() => onOpenAgent(member.agentCode)}
			type="button"
		>
			{member.name}
		</button>
	);
}

function Joined({ member, today }: { member: TeamMember; today: string }) {
	if (member.joined === null) return <>No date</>;
	return (
		<span className="flex flex-wrap items-baseline gap-x-2">
			{longDayLabel(member.joined)}
			<span className="text-caption text-muted-foreground">
				{tenureLabel(member.joined, today)}
			</span>
		</span>
	);
}
