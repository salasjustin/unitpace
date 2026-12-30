import { ListFilterIcon, SearchIcon, XIcon } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
	drawnTree,
	everyMember,
	findMember,
	inactiveList,
	parentOf,
	sortedTree,
	type TeamMember,
	type TeamSortKey,
	type UnitTeam,
} from "@/team/members";
import { InactiveList } from "./inactive-list";
import {
	MarkInactiveDialog,
	type SetInactive,
	taggedNotice,
	useTagPress,
} from "./mark-inactive";
import { type Layout, LayoutSwitch } from "./segmented-switch";
import { TeamRows, type TeamSort } from "./team-rows";
import { TeamTree } from "./team-tree";

export interface TeamTableProps {
	team: UnitTeam;
	/** manila yyyy-mm-dd: tenure is read off the joined date against this */
	today: string;
	/** the sorted column, off the url; null is the default a-to-z order */
	sort?: TeamSort | null;
	/** a heading pressed: the route moves the sort on and writes it to the url */
	onSort?: (key: TeamSortKey) => void;
	/** tags an agent inactive or takes the tag off; without it neither press is drawn */
	onSetInactive?: SetInactive;
	onOpenAgent: (agentCode: string) => void;
	/** the *No invite yet* chip becomes the press that invites that code; without it the chip is inert */
	onInviteAgent?: (member: TeamMember) => void;
	/** drawn right after the search field, in its row: the route's own press, such as Invite */
	action?: ReactNode;
	className?: string;
}

export function TeamTable({
	team,
	today,
	sort = null,
	onSort,
	onSetInactive,
	onOpenAgent,
	onInviteAgent,
	action,
	className,
}: TeamTableProps) {
	const [query, setQuery] = useState("");
	const [layout, setLayout] = useState<Layout>("table");
	const [showDelisted, setShowDelisted] = useState(false);
	// the agent whose *Mark inactive* is waiting on its confirmation
	const [marking, setMarking] = useState<TeamMember | null>(null);
	// a tag just written: its press has gone with the row, and focus waits for the re-read to land
	const [landing, setLanding] = useState<Landing | null>(null);
	const [notice, setNotice] = useState("");
	const { phase, press } = useTagPress(onSetInactive);
	const searchBox = useRef<HTMLInputElement>(null);
	const inactiveHeading = useRef<HTMLHeadingElement>(null);
	const anyDelisted = useMemo(
		() => everyMember(team.directs).some((m) => m.delistedOn !== null),
		[team.directs],
	);
	// inactive agents are off the tree at every depth, their directs under their own upline; the
	// delisted filter then reads the tree as it did before, and the sort comes last because
	// hiding a delisted agent re-sorts the top level a to z
	const drawn = useMemo(
		() => drawnTree(team.directs, { showDelisted }),
		[team.directs, showDelisted],
	);
	const shown = useMemo(
		() => (sort ? sortedTree(drawn, sort.key, sort.direction) : drawn),
		[drawn, sort],
	);
	const inactive = useMemo(() => inactiveList(team.directs), [team.directs]);
	const view = useMemo(() => buildView(shown, query), [shown, query]);
	const inactiveShown = useMemo(
		() => inactive.filter((member) => hits(member, query.trim().toLowerCase())),
		[inactive, query],
	);
	// keyed off the read that carries the tag, not the write's answer: the row moves when it lands
	useEffect(() => {
		if (!landing) return;
		const listed = inactive.some((m) => m.agentCode === landing.agentCode);
		if (listed !== landing.inactive) return;
		// a search drew this agent's row for a match in their downline, and it hides them from the list
		const hiddenBySearch =
			landing.inactive &&
			!inactiveShown.some((m) => m.agentCode === landing.agentCode);
		// the Inactive heading while the list is drawn and shows them; otherwise the search, which is always there
		(hiddenBySearch
			? searchBox.current
			: (inactiveHeading.current ?? searchBox.current)
		)?.focus();
		if (!hiddenBySearch)
			setNotice(taggedNotice(landing.name, landing.inactive));
		setLanding(null);
	}, [landing, inactive, inactiveShown]);

	const searching = query.trim().length > 0;
	// a search opens the branches it found, and so does flipping the filter under one; the reader's
	// own toggles hold until then
	const viewKey = searching ? `${showDelisted}|${query.trim()}` : "";
	const empty = searching ? "No one matches that search." : "Nobody here yet.";

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<div className="flex flex-wrap items-center gap-3">
				{/* basis-full keeps the field on its own line: the wrap row would otherwise satisfy itself by squeezing it to its zero min-content width. from md the row shares, so the same squeeze is held off by a floor wide enough for the placeholder — the max width is a ceiling and holds nothing up from below */}
				<div className="relative flex min-w-0 basis-full items-center md:max-w-(--field-w) md:min-w-(--select-w) md:flex-1">
					<SearchIcon
						aria-hidden="true"
						className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
					/>
					{/* md: keeps phones at 16px against iOS focus zoom; ! beats the vendored input's md:text-sm */}
					<Input
						aria-label="Search the team"
						className="h-9 pl-9 pr-10 md:text-subtle!"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Name or agent code"
						ref={searchBox}
						value={query}
					/>
					{searching ? (
						<button
							aria-label="Clear search"
							className="absolute right-1.5 grid size-6 place-items-center rounded-sm outline-none after:absolute after:-inset-2.5 focus-visible:shadow-(--ring-focus)"
							onClick={() => setQuery("")}
							type="button"
						>
							<XIcon aria-hidden="true" className="size-3.5" />
						</button>
					) : null}
				</div>
				{action}
				{/* the table carries this on its Status heading; the tree has no heading row to hold it */}
				{anyDelisted && layout === "tree" ? (
					<ShowDelisted checked={showDelisted} onChange={setShowDelisted} />
				) : null}
				{/* the tree's matches only: an inactive one is in the list below, which counts its own */}
				<p className="text-note text-muted-foreground" role="status">
					{searching ? matchLabel(view.matches) : null}
				</p>
				<LayoutSwitch className="ml-auto" onChange={setLayout} value={layout} />
			</div>

			{layout === "tree" ? (
				<TeamTree
					empty={empty}
					onOpenAgent={onOpenAgent}
					root={
						team.manager && { name: team.manager.name, note: "Unit Manager" }
					}
					rows={view.rows}
				/>
			) : (
				<TeamRows
					empty={empty}
					label="Direct agents"
					onInviteAgent={onInviteAgent}
					// the row drawn under a search is pruned to its matches: the dialog counts the whole branch
					onMarkInactive={
						onSetInactive
							? (member) =>
									setMarking(findMember(drawn, member.agentCode) ?? member)
							: undefined
					}
					onOpenAgent={onOpenAgent}
					onSort={onSort}
					rows={view.rows}
					seed={{ key: viewKey, ids: view.openIds }}
					sort={sort}
					statusFilter={
						anyDelisted ? (
							<DelistedFilter
								onChange={setShowDelisted}
								showDelisted={showDelisted}
							/>
						) : null
					}
					today={today}
				/>
			)}

			{onSetInactive && inactiveShown.length > 0 ? (
				<InactiveList
					headingRef={inactiveHeading}
					members={inactiveShown}
					onMarkActive={async (member) => {
						setNotice("");
						if (await press(member, false)) {
							setLanding(landed(member, false));
						}
					}}
					onOpenAgent={onOpenAgent}
					phase={phase}
					today={today}
				/>
			) : null}

			{marking && onSetInactive ? (
				<MarkInactiveDialog
					focusAfterDone={() => setLanding(landed(marking, true))}
					member={marking}
					onAct={(member, inactive) => {
						setNotice("");
						return onSetInactive(member, inactive);
					}}
					onOpenChange={(open) => {
						if (!open) setMarking(null);
					}}
					showDelisted={showDelisted}
					upline={parentOf(team, marking.agentCode, { showDelisted })}
				/>
			) : null}

			<p aria-live="polite" className="sr-only">
				{notice}
			</p>
		</div>
	);
}

function ShowDelisted({
	checked,
	onChange,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
}) {
	const id = useId();
	return (
		<label className="flex items-center gap-2 text-subtle" htmlFor={id}>
			<Checkbox
				checked={checked}
				id={id}
				onCheckedChange={(next) => onChange(next === true)}
			/>
			Show delisted
		</label>
	);
}

// a dense row's icon press: 28px drawn, 44px hit through the ::after
const filterPress = cn("relative size-7 after:absolute after:-inset-2");

/** the Status heading's press: solid while delisted rows are shown, so the filter reads without opening it */
function DelistedFilter({
	showDelisted,
	onChange,
}: {
	showDelisted: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					aria-label={
						showDelisted ? "Filter status, delisted shown" : "Filter status"
					}
					className={filterPress}
					size="icon-sm"
					type="button"
					variant={showDelisted ? "default" : "ghost"}
				>
					<ListFilterIcon aria-hidden="true" />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				aria-label="Filter status"
				className="w-auto"
			>
				<ShowDelisted checked={showDelisted} onChange={onChange} />
			</PopoverContent>
		</Popover>
	);
}

interface Landing {
	agentCode: string;
	name: string;
	/** the tag written: true once they are on the Inactive list, false once they are back on the tree */
	inactive: boolean;
}

const landed = (
	{ agentCode, name }: TeamMember,
	inactive: boolean,
): Landing => ({ agentCode, name, inactive });

const matchLabel = (matches: number) =>
	matches === 1 ? "1 match" : `${matches} matches`;

interface View {
	rows: TeamMember[];
	matches: number;
	/** the branches a search found the match beneath: open, so the match is on screen without a click */
	openIds: ReadonlySet<string>;
}

function buildView(directs: TeamMember[], query: string): View {
	const q = query.trim().toLowerCase();
	if (q === "") return { rows: directs, matches: 0, openIds: new Set() };

	const openIds = new Set<string>();
	return {
		rows: pruned(directs, q, openIds),
		matches: hitCount(directs, q),
		openIds,
	};
}

const hits = (member: TeamMember, q: string) =>
	member.name.toLowerCase().includes(q) ||
	member.agentCode.toLowerCase().includes(q);

const hitCount = (members: TeamMember[], q: string): number =>
	members.reduce(
		(total, member) =>
			total + (hits(member, q) ? 1 : 0) + hitCount(member.directs, q),
		0,
	);

/** a branch survives when it matches — whole, so its manpower still counts — or when something beneath it does */
function pruned(
	members: TeamMember[],
	q: string,
	openIds: Set<string>,
): TeamMember[] {
	const kept: TeamMember[] = [];
	for (const member of members) {
		if (hits(member, q)) {
			kept.push(member);
			continue;
		}
		const below = pruned(member.directs, q, openIds);
		if (below.length === 0) continue;
		openIds.add(member.id);
		kept.push({ ...member, directs: below });
	}
	return kept;
}
