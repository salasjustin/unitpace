import {
	ArrowDownIcon,
	ArrowUpIcon,
	ChevronsUpDownIcon,
	UserRoundMinusIcon,
} from "lucide-react";
import { type MouseEvent, type ReactNode, useState } from "react";
import {
	longDayLabel,
	shortDayLabel,
	tenureLabel,
} from "@/components/agent/format";
import { initialsOf } from "@/components/app-shell/nav";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
	countBelow,
	type TeamMember,
	type TeamSortDirection,
	type TeamSortKey,
} from "@/team/members";

/** the column the table is sorted on, and which way; null is the default a-to-z order */
export interface TeamSort {
	key: TeamSortKey;
	direction: TeamSortDirection;
}

export interface TeamRowsProps {
	/** the top level to draw; each row opens to its own directs */
	rows: TeamMember[];
	/** manila yyyy-mm-dd: tenure is read off the joined date against this */
	today: string;
	onOpenAgent: (agentCode: string) => void;
	/** the *No invite yet* chip becomes the press that invites that code; without it the chip is inert */
	onInviteAgent?: (member: TeamMember) => void;
	/** the table's accessible name */
	label: string;
	/** what the body says when there is nothing to draw */
	empty: string;
	/** branches open before the reader touches anything; a new `key` re-seeds them */
	seed?: { key: string; ids: ReadonlySet<string> };
	/** drawn after the Status heading, inside its cell: the screen's own filter press */
	statusFilter?: ReactNode;
	/** the sorted column, when the screen sorts; the *Joined* and *Manpower* headings press only with `onSort` */
	sort?: TeamSort | null;
	onSort?: (key: TeamSortKey) => void;
	/** the row's *Mark inactive* glyph, in a trailing column; without it the column is not drawn */
	onMarkInactive?: (member: TeamMember) => void;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3");
// the name column holds its place while the rest scrolls past it on a phone
const nameCell = cn(cell, "sticky left-0 text-ui");
const chip = cn("rounded-pill px-(--space-9) py-(--space-3) text-tab");
const outlineChip = cn(chip, "text-(--slate-600) shadow-(--ring-strong)");
// the shell's user pill draws a press on a chip the same way
const chipPress = cn(
	"hover:bg-accent hover:text-foreground outline-none focus-visible:shadow-(--ring-focus)",
);
const delistedChip = cn(chip, "bg-muted text-muted-foreground");

const statusChip: Record<
	TeamMember["status"],
	{ label: string; solid: boolean }
> = {
	active: { label: "Active", solid: true },
	invited: { label: "Invite not opened", solid: false },
	// the read returns a closed seat until its termination date arrives
	closed: { label: "Seat closed", solid: false },
	// an imported code no seat carries: the chip names what the um would do about it, and is the
	// press that does it wherever the screen wires one
	no_seat: { label: "No invite yet", solid: false },
};

const NOTHING_OPEN: ReadonlySet<string> = new Set();

/** the team tree as a table: the rows the Team screen and one agent's detail both draw */
export function TeamRows({
	rows,
	today,
	onOpenAgent,
	onInviteAgent,
	label,
	empty,
	seed,
	statusFilter,
	sort,
	onSort,
	onMarkInactive,
	className,
}: TeamRowsProps) {
	const seedKey = seed?.key ?? "";
	const seedIds = seed?.ids ?? NOTHING_OPEN;
	const [seededFor, setSeededFor] = useState(seedKey);
	const [open, setOpen] = useState<ReadonlySet<string>>(seedIds);
	if (seededFor !== seedKey) {
		setSeededFor(seedKey);
		setOpen(seedIds);
	}

	const toggle = (id: string) =>
		setOpen((shown) => {
			const next = new Set(shown);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	const lines = visibleLines(rows, open, 0);

	return (
		<div className={cn("overflow-hidden rounded-md bg-card frame", className)}>
			<Table aria-label={label}>
				<TableHeader className="bg-(--surface-muted) text-caption">
					<TableRow>
						<TableHead
							className={cn(headCell, "sticky left-0 bg-(--surface-muted)")}
						>
							Name
						</TableHead>
						<TableHead className={headCell}>Agent code</TableHead>
						<TableHead className={headCell}>
							{statusFilter ? (
								<span className="flex items-center gap-1">
									Status
									{statusFilter}
								</span>
							) : (
								"Status"
							)}
						</TableHead>
						<SortHead
							className={headCell}
							label="Joined"
							onSort={onSort}
							sort={sort}
							sortKey="joined"
						/>
						<SortHead
							className={cn(headCell, "text-right")}
							label="Manpower"
							onSort={onSort}
							sort={sort}
							sortKey="manpower"
						/>
						{onMarkInactive ? (
							<TableHead
								className={cn(headCell, "sticky right-0 bg-(--surface-muted)")}
							>
								<span className="sr-only">Actions</span>
							</TableHead>
						) : null}
					</TableRow>
				</TableHeader>
				<TableBody>
					{lines.length === 0 ? (
						<TableRow>
							<TableCell
								className={cn(cell, "text-subtle text-muted-foreground")}
								colSpan={onMarkInactive ? 6 : 5}
							>
								{empty}
							</TableCell>
						</TableRow>
					) : (
						lines.map((line) => (
							<MemberRow
								depth={line.depth}
								expanded={open.has(line.member.id)}
								key={line.member.id}
								member={line.member}
								onInviteAgent={onInviteAgent}
								onMarkInactive={onMarkInactive}
								onOpenAgent={onOpenAgent}
								onToggle={toggle}
								today={today}
							/>
						))
					)}
				</TableBody>
			</Table>
		</div>
	);
}

/**
 * a heading that sorts its column when the screen wires `onSort`, and is plain text where it does
 * not. the glyph is 12px, the size of the heading beside it, with the tap area carried by an overlay
 */
function SortHead({
	label,
	sortKey,
	sort,
	onSort,
	className,
}: {
	label: string;
	sortKey: TeamSortKey;
	sort?: TeamSort | null;
	onSort?: (key: TeamSortKey) => void;
	className: string;
}) {
	if (!onSort) return <TableHead className={className}>{label}</TableHead>;
	const direction = sort?.key === sortKey ? sort.direction : null;
	const Glyph =
		direction === "asc"
			? ArrowUpIcon
			: direction === "desc"
				? ArrowDownIcon
				: ChevronsUpDownIcon;
	return (
		<TableHead
			aria-sort={
				direction === "asc"
					? "ascending"
					: direction === "desc"
						? "descending"
						: undefined
			}
			className={cn(className, direction && "text-foreground")}
		>
			<button
				className="relative inline-flex items-center gap-1 outline-none after:absolute after:-inset-3 focus-visible:shadow-(--ring-focus)"
				onClick={() => onSort(sortKey)}
				type="button"
			>
				{label}
				<Glyph aria-hidden="true" className="size-3" />
			</button>
		</TableHead>
	);
}

/** a delisted member's mark, in place of the status word: the day they left */
export function DelistedChip({ on }: { on: string }) {
	return <span className={delistedChip}>Delisted {shortDayLabel(on)}</span>;
}

/** the status word as both the table and the agent's identity strip draw it */
export function StatusChip({
	status,
	inactive = false,
	invite,
}: {
	status: TeamMember["status"];
	/**
	 * the um's inactive tag: *Inactive* in place of *Active*, which it contradicts, and of *No invite
	 * yet*, which the roster-only page already says in words. an invited or closed seat keeps its
	 * word, a sign-in fact the tag does not change
	 */
	inactive?: boolean;
	/**
	 * the press on a code with no seat, and the name it announces — a column of bare *No invite yet*
	 * presses names nobody. only `no_seat` takes it; every other status stays a plain word
	 */
	invite?: {
		name: string;
		onPress: (event: MouseEvent<HTMLButtonElement>) => void;
	};
}) {
	if (inactive && (status === "active" || status === "no_seat"))
		return <span className={outlineChip}>Inactive</span>;
	const { label, solid } = statusChip[status];
	if (status === "no_seat" && invite)
		return (
			<button
				aria-label={`Invite ${invite.name}`}
				className={cn(outlineChip, chipPress)}
				onClick={invite.onPress}
				type="button"
			>
				{label}
			</button>
		);
	return (
		<span
			className={
				solid
					? cn(chip, "bg-primary font-semibold text-primary-foreground")
					: outlineChip
			}
		>
			{label}
		</span>
	);
}

function MemberRow({
	member,
	depth,
	today,
	expanded,
	onToggle,
	onOpenAgent,
	onInviteAgent,
	onMarkInactive,
}: {
	member: TeamMember;
	depth: number;
	today: string;
	expanded: boolean;
	onToggle: (id: string) => void;
	onOpenAgent: (agentCode: string) => void;
	onInviteAgent?: (member: TeamMember) => void;
	onMarkInactive?: (member: TeamMember) => void;
}) {
	const below = countBelow(member);
	const { agentCode, delistedOn } = member;
	// the row's own ground, for the two sticky cells the others scroll under; through cn so the
	// conformance gate sees it
	const ground = cn(
		expanded ? "bg-accent" : depth > 0 ? "bg-(--surface-muted)" : "bg-card",
	);

	return (
		<TableRow
			// the vendored row tints an expanded one through :has, which outranks a plain class here:
			// the selected surface has to land on the same variant to replace it
			className={cn(
				depth > 0 && "bg-(--surface-muted)",
				"has-aria-expanded:bg-accent",
			)}
			// pointer convenience only — the keyboard path is the manpower button below
			onClick={below > 0 ? () => onToggle(member.id) : undefined}
		>
			<TableCell
				// the sticky name cell scrolls over the other cells, so it carries the row's own ground
				className={cn(nameCell, ground)}
			>
				<span className="flex items-center gap-2 max-md:items-start">
					<MemberAvatar name={member.name} />
					{/* every code on the table has a detail page, a code with no seat included —
					    it draws the roster's own facts rather than denying the agent exists. a delisted
					    code is the exception: the detail read refuses it */}
					{delistedOn === null ? (
						<button
							className="text-left hover:text-(--slate-600) max-md:whitespace-normal"
							onClick={(event) => {
								// the row toggles under the pointer; opening the agent is not that
								event.stopPropagation();
								onOpenAgent(agentCode);
							}}
							type="button"
						>
							{member.name}
						</button>
					) : (
						<span>{member.name}</span>
					)}
				</span>
			</TableCell>
			<TableCell className={cn(cell, "font-mono text-note font-bold")}>
				{agentCode}
			</TableCell>
			<TableCell className={cell}>
				{delistedOn === null ? (
					<span className="flex items-center gap-2">
						<StatusChip
							invite={
								onInviteAgent
									? {
											name: member.name,
											onPress: (event) => {
												// the row toggles under the pointer; inviting this code is not that
												event.stopPropagation();
												onInviteAgent(member);
											},
										}
									: undefined
							}
							status={member.status}
						/>
						{member.invitedOn === null ? null : (
							<span className="text-caption font-regular text-muted-foreground">
								Invited {shortDayLabel(member.invitedOn)}
							</span>
						)}
					</span>
				) : (
					<DelistedChip on={delistedOn} />
				)}
			</TableCell>
			<TableCell className={cn(cell, "text-subtle text-(--slate-600)")}>
				{member.joined === null ? (
					"No date"
				) : (
					<span className="flex items-baseline gap-2 max-md:flex-col max-md:items-start max-md:gap-0">
						{longDayLabel(member.joined)}{" "}
						<span className="text-caption text-(--text-placeholder)">
							{tenureLabel(member.joined, today)}
						</span>
					</span>
				)}
			</TableCell>
			<TableCell className={cn(cell, "text-right tabular-nums")}>
				{below === 0 ? (
					<span className="text-subtle text-(--text-placeholder)">0</span>
				) : (
					<button
						aria-expanded={expanded}
						aria-label={`${expanded ? "Hide" : "Show"} the ${below} in ${member.name}'s downline`}
						className="font-mono text-note font-medium text-muted-foreground hover:text-foreground"
						onClick={(event) => {
							// the row carries the same toggle; twice is back where it started
							event.stopPropagation();
							onToggle(member.id);
						}}
						type="button"
					>
						(+{below})
					</button>
				)}
			</TableCell>
			{onMarkInactive ? (
				<TableCell className={cn("sticky right-0 px-5", ground)}>
					{/* a delisted agent has left the unit, so there is nothing to tag; the cell stays so the columns hold */}
					{delistedOn === null ? (
						<button
							aria-label={`Mark ${member.name} inactive`}
							className="relative block size-3.5 text-muted-foreground outline-none after:absolute after:-inset-4 focus-visible:shadow-(--ring-focus)"
							onClick={(event) => {
								// the row toggles under the pointer; tagging this agent is not that
								event.stopPropagation();
								onMarkInactive(member);
							}}
							title="Mark inactive"
							type="button"
						>
							<UserRoundMinusIcon aria-hidden="true" className="size-3.5" />
						</button>
					) : null}
				</TableCell>
			) : null}
		</TableRow>
	);
}

/** the avatar's own size in px; the initials carry the type role cut for it */
type AvatarSize = 20 | 32 | 40;

const avatarBox: Record<AvatarSize, string> = {
	20: cn("size-5"),
	32: cn("size-8"),
	40: cn("size-10"),
};
const avatarInitials: Record<AvatarSize, string> = {
	20: cn("text-initials-20"),
	32: cn("text-initials-32"),
	40: cn("text-initials-40"),
};

/** the initials chip beside a name; the shell's own avatar is private to that file */
export function MemberAvatar({
	name,
	size = 20,
}: {
	name: string;
	size?: AvatarSize;
}) {
	return (
		<Avatar className={cn(avatarBox[size], "shrink-0")}>
			<AvatarFallback
				aria-hidden="true"
				className="bg-(--slate-200) text-(--slate-700)"
			>
				{/* the role sits on a child: the vendored fallback's cn would drop it beside a colour */}
				<span className={avatarInitials[size]}>{initialsOf(name)}</span>
			</AvatarFallback>
		</Avatar>
	);
}

interface Line {
	member: TeamMember;
	depth: number;
}

/** the tree as the table draws it: a member, then the people under them while their row is open */
function visibleLines(
	members: TeamMember[],
	open: ReadonlySet<string>,
	depth: number,
): Line[] {
	return members.flatMap((member) =>
		open.has(member.id) && member.directs.length > 0
			? [{ member, depth }, ...visibleLines(member.directs, open, depth + 1)]
			: [{ member, depth }],
	);
}
