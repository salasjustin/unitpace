import { cn } from "@/lib/utils";
import { countBelow, type TeamMember } from "@/team/members";
import { DelistedChip, MemberAvatar } from "./team-rows";

export interface TreeRoot {
	name: string;
	/** the line under the name: the unit manager's title, or *You* on the leader's own view */
	note: string;
}

export interface TeamTreeProps {
	/** the person everything hangs under, drawn alone at the top; nothing is drawn above when null */
	root: TreeRoot | null;
	rows: TeamMember[];
	onOpenAgent: (agentCode: string) => void;
	/** said in place of the whole tree, root included, when `rows` is empty */
	empty: string;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const node = cn("flex flex-col items-center gap-2 text-center");
// the drop from the level's hairline onto the node below it
const drop = cn("h-5 w-px bg-border");
// one level's hairline, drawn as each column's own two halves: it starts at the first node's centre
// and stops at the last one's, and a lone column draws neither half
const siblingLine = cn(
	"before:absolute before:top-0 before:left-0 before:h-px before:w-1/2 before:bg-border",
	"after:absolute after:top-0 after:right-0 after:h-px after:w-1/2 after:bg-border",
	"first:before:hidden last:after:hidden",
);

/** the unit as a genealogy: the whole visible set, drawn (spec/product.md §5, Team) */
export function TeamTree({
	root,
	rows,
	onOpenAgent,
	empty,
	className,
}: TeamTreeProps) {
	if (rows.length === 0)
		return (
			<p
				className={cn("px-5 py-3 text-subtle text-muted-foreground", className)}
			>
				{empty}
			</p>
		);

	const branches = rows.map((member) => (
		<Branch
			key={member.id}
			linked={root !== null}
			member={member}
			onOpenAgent={onOpenAgent}
		/>
	));

	return (
		// wider than the screen is the normal shape of a unit; the tree scrolls rather than stacking
		<div className={cn("overflow-x-auto pt-2", className)}>
			{root === null ? (
				<ul
					aria-label="Team tree"
					className="flex w-max min-w-full items-start"
				>
					{branches}
				</ul>
			) : (
				<ul
					aria-label="Team tree"
					className="flex w-max min-w-full flex-col items-stretch"
				>
					<li className="flex flex-col items-center">
						<span className={node}>
							<MemberAvatar name={root.name} size={40} />
							<span className="flex flex-col items-center gap-0.5">
								<span className="text-note font-semibold">{root.name}</span>
								<span className="text-caption font-regular text-muted-foreground">
									{root.note}
								</span>
							</span>
						</span>
						<span aria-hidden="true" className={drop} />
						<ul className="flex items-start">{branches}</ul>
					</li>
				</ul>
			)}
		</div>
	);
}

/** one person and everyone under them: a column of its own, hung off the level's hairline */
function Branch({
	member,
	linked,
	onOpenAgent,
}: {
	member: TeamMember;
	/** false only at the top of a tree with nobody above it, where there is no hairline to hang from */
	linked: boolean;
	onOpenAgent: (agentCode: string) => void;
}) {
	const below = countBelow(member);
	const name = (
		<span className="flex flex-col items-center gap-0.5">
			<span className="text-note font-semibold text-balance group-hover:text-(--slate-600)">
				{member.name}
			</span>
			{below === 0 ? null : (
				<span className="text-caption text-muted-foreground">
					{below} in downline
				</span>
			)}
		</span>
	);

	return (
		<li
			className={cn(
				"relative flex flex-col items-center px-2",
				linked && siblingLine,
			)}
		>
			{linked ? <span aria-hidden="true" className={drop} /> : null}
			{/* the detail read refuses a delisted code, so that node is no press */}
			{member.delistedOn === null ? (
				<button
					className={cn(node, "group rounded-md")}
					onClick={() => onOpenAgent(member.agentCode)}
					type="button"
				>
					<MemberAvatar name={member.name} size={40} />
					{name}
				</button>
			) : (
				<span className={node}>
					<MemberAvatar name={member.name} size={40} />
					{name}
					<DelistedChip on={member.delistedOn} />
				</span>
			)}
			{member.directs.length === 0 ? null : (
				<>
					<span aria-hidden="true" className={drop} />
					<ul className="flex items-start">
						{member.directs.map((direct) => (
							<Branch
								key={direct.id}
								linked
								member={direct}
								onOpenAgent={onOpenAgent}
							/>
						))}
					</ul>
				</>
			)}
		</li>
	);
}
