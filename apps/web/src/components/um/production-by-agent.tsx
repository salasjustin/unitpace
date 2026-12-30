import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { useId, useState } from "react";
import type {
	Figures,
	Production,
	ProductionNode,
} from "@/carrier/performance.server";
import { shareOf } from "@/components/agent/format";
import { wholePesoLabel } from "@/components/import/format";
import { RankCrown } from "@/components/rank-crown";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { type CrownPlace, crownedPlaces } from "@/rank/places";
import { COLLAPSED_ROWS, MoreAgentsRow } from "./more-agents-row";
import { ProductionRoots } from "./production-roots";
import { MemberAvatar } from "./team-rows";

/** the columns a press can order the table by; the share is read-only */
type SortKey = "name" | "api" | "cases";

interface Sort {
	key: SortKey;
	direction: "asc" | "desc";
}

/** the desktop panel on show: the flat table, or the tree drawn as roots */
type View = "table" | "visual";

export interface ProductionByAgentProps {
	/** the tree and the unit's own total, which is every share's denominator */
	production: Production;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-2.5 whitespace-nowrap");
const footCell = cn("px-5 py-3 whitespace-nowrap text-ui font-semibold");
const sortIcon = cn("size-3.5");
const shareBar = cn(
	"rounded-(--radius-track) [&>[data-slot=progress-indicator]]:bg-(--slate-700)",
);
const shareLabel = cn(
	"text-caption font-regular text-muted-foreground tabular-nums",
);
// the vendored list and trigger merge with the plain cn, so an override shares its variant prefix
const viewList = cn(
	"gap-1 rounded-md p-1 group-data-horizontal/tabs:h-auto max-lg:hidden",
);
const viewTab = cn(
	"flex-none rounded-sm px-2.5 text-muted-foreground data-active:bg-card data-active:text-foreground",
	"group-data-[variant=default]/tabs-list:data-active:shadow-(--ring-default)",
	// a touch press gets 44px of height without the list growing; the vendored trigger spends after: on its line variant
	"pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2.5",
);
// the section clips an outer ring, and the token file draws no inset one: the focus colour as an inset outline
const card = cn("rounded-md bg-card frame");
const panelFocus = cn(
	"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus-ring)",
);
const terminatedChip = cn(
	"flex-none text-caption font-regular text-muted-foreground",
);

/** the unit's issued production per agent, each on their own figures (spec/product.md §5) */
export function ProductionByAgent({
	production,
	className,
}: ProductionByAgentProps) {
	const titleId = useId();
	const [sort, setSort] = useState<Sort>({ key: "api", direction: "desc" });
	const [view, setView] = useState<View>("table");
	const tableId = useId();
	const [expanded, setExpanded] = useState(false);

	const { tree, total } = production;
	const agents = everyAgent(tree);
	const rows = ordered(agents, sort);
	const hidden = rows.length - COLLAPSED_ROWS;
	const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
	const crowned = crownedOn(agents);

	const press = (key: SortKey) =>
		setSort((current) =>
			current.key === key
				? { key, direction: current.direction === "asc" ? "desc" : "asc" }
				: { key, direction: OPENS_AT[key] },
		);

	return (
		<section aria-labelledby={titleId} className={className}>
			{/* the phone keeps the list alone: roots is too cramped at 375, so the switch is desktop's */}
			<Tabs
				className="gap-2"
				onValueChange={(value) => setView(value as View)}
				value={view}
			>
				<div className="flex items-center gap-3">
					<h2 className="mr-auto font-display text-h4" id={titleId}>
						By agent
					</h2>
					{tree.length === 0 ? null : (
						<TabsList
							aria-label="Production by agent view"
							className={viewList}
						>
							<TabsTrigger className={viewTab} value="table">
								{/* the role sits on a child: on the trigger the vendored text-sm is emitted after it and wins */}
								<span className="text-caption font-semibold">Table</span>
							</TabsTrigger>
							<TabsTrigger className={viewTab} value="visual">
								<span className="text-caption font-semibold">Visual</span>
							</TabsTrigger>
						</TabsList>
					)}
				</div>

				{tree.length === 0 ? (
					<Empty className={card}>
						<EmptyHeader>
							<EmptyTitle>
								{/* the role sits on a child: the vendored title's cn would drop it */}
								<span className="text-h4">No agents yet</span>
							</EmptyTitle>
							<EmptyDescription>
								<span className="text-subtle">
									Import the Agent List and the unit's people show up here, with
									whatever the NAP file credits them.
								</span>
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<div className={cn(card, "overflow-hidden")}>
						<TabsContent
							className={cn(panelFocus, "max-lg:hidden")}
							value="table"
						>
							<Table aria-label="Production by agent" id={tableId}>
								<TableHeader className="bg-(--surface-muted) text-caption">
									<TableRow>
										<SortHead
											label="Agent"
											onPress={press}
											sort={sort}
											sortKey="name"
										/>
										<SortHead
											className="w-2/5"
											label="Issued sales"
											onPress={press}
											sort={sort}
											sortKey="api"
										/>
										<SortHead
											align="right"
											className="w-14"
											label="Cases"
											onPress={press}
											sort={sort}
											sortKey="cases"
										/>
									</TableRow>
								</TableHeader>
								<TableBody>
									{shown.map((node) => (
										<AgentRow
											crown={crowned.get(node.agentCode) ?? null}
											key={node.agentCode}
											node={node}
											total={total}
										/>
									))}
									{hidden > 0 ? (
										<MoreAgentsRow
											expanded={expanded}
											hidden={hidden}
											onToggle={() => setExpanded(!expanded)}
											span={3}
											tableId={tableId}
										/>
									) : null}
								</TableBody>
								<TableFooter className="bg-(--surface-muted)">
									<TableRow>
										<TableCell className={footCell}>Unit total</TableCell>
										<TableCell className={cn(footCell, "tabular-nums")}>
											{wholePesoLabel(total.api)}
										</TableCell>
										<TableCell
											className={cn(footCell, "text-right tabular-nums")}
										>
											{total.cases}
										</TableCell>
									</TableRow>
								</TableFooter>
							</Table>
						</TabsContent>
						<TabsContent
							className={cn(panelFocus, "max-lg:hidden")}
							value="visual"
						>
							<ProductionRoots
								className="px-5 pt-4 pb-5"
								production={production}
							/>
						</TabsContent>

						{/* the phone reads a list, biggest first: no column to press, and nothing rides off 375 */}
						<ul aria-label="Production by agent" className="lg:hidden">
							{rows.map((node) => (
								<AgentItem
									crown={crowned.get(node.agentCode) ?? null}
									key={node.agentCode}
									node={node}
									total={total}
								/>
							))}
							<li className="flex items-baseline gap-2.5 bg-(--surface-muted) px-4 py-3 text-ui font-semibold tabular-nums">
								<span className="mr-auto">Unit total</span>{" "}
								<span>{wholePesoLabel(total.api)}</span>{" "}
								<span className="text-caption font-regular text-muted-foreground">
									{casesLabel(total.cases)}
								</span>
							</li>
						</ul>
					</div>
				)}
			</Tabs>
		</section>
	);
}

/** a column head that sorts: the arrow says which way, `aria-sort` says it to the reader */
function SortHead({
	sortKey,
	label,
	sort,
	onPress,
	align,
	className,
}: {
	sortKey: SortKey;
	label: string;
	sort: Sort;
	onPress: (key: SortKey) => void;
	align?: "right";
	className?: string;
}) {
	const sorted = sort.key === sortKey;
	return (
		<TableHead
			aria-sort={
				sorted
					? sort.direction === "asc"
						? "ascending"
						: "descending"
					: undefined
			}
			className={cn(
				headCell,
				align === "right" && "text-right",
				sorted && "text-foreground",
				className,
			)}
		>
			{/* the padding lifts the hit area to the 24px floor; the margin hands the head its height back */}
			<button
				className="-my-1 inline-flex items-center gap-1 py-1"
				onClick={() => onPress(sortKey)}
				type="button"
			>
				{label}
				{sorted ? (
					sort.direction === "asc" ? (
						<ArrowUpIcon aria-hidden="true" className={sortIcon} />
					) : (
						<ArrowDownIcon aria-hidden="true" className={sortIcon} />
					)
				) : (
					<ArrowUpDownIcon
						aria-hidden="true"
						className={cn(sortIcon, "text-(--slate-300)")}
					/>
				)}
			</button>
		</TableHead>
	);
}

function AgentRow({
	node,
	total,
	crown,
}: {
	node: ProductionNode;
	total: Figures;
	/** the crowned place this agent holds; null where they hold none */
	crown: Crown | null;
}) {
	const { own } = node;
	return (
		<TableRow>
			<TableCell className={cn(cell, "text-ui")}>
				{/* photo · name · crown (design-system.md §Ranking rows). the cell neither wraps nor
				    truncates, the table scrolling sideways when squeezed, so the crown after a long name
				    stays drawn; a tie is said to a screen reader alone */}
				<span className="flex items-center gap-2">
					<MemberAvatar name={node.name} />
					{node.name}
					<CrownMark crown={crown} />
					{node.terminated ? (
						<span className={terminatedChip}>Terminated</span>
					) : null}
				</span>
			</TableCell>
			<TableCell className={cell}>
				<span className="flex items-center gap-2.5">
					<span
						className={cn(
							"min-w-16 text-ui font-semibold tabular-nums",
							figureTone(own.api),
						)}
					>
						{wholePesoLabel(own.api)}
					</span>
					<ShareBar part={own.api} total={total.api} />
					<span className={cn(shareLabel, "min-w-8 text-right")}>
						{shareOf(own.api, total.api).label}
					</span>
				</span>
			</TableCell>
			<TableCell
				className={cn(
					cell,
					"text-right text-ui tabular-nums",
					figureTone(own.cases),
				)}
			>
				{own.cases}
			</TableCell>
		</TableRow>
	);
}

/** the phone's row: name and sales on one line, the share and the rest on the next */
function AgentItem({
	node,
	total,
	crown,
}: {
	node: ProductionNode;
	total: Figures;
	crown: Crown | null;
}) {
	const { own } = node;
	return (
		<li className="flex flex-col gap-1.5 px-4 py-2.5 shadow-(--divider-bottom)">
			<span className="flex items-center gap-2">
				<span className="min-w-0 truncate text-ui">{node.name}</span>
				<CrownMark crown={crown} />
				<span
					className={cn(
						"ml-auto shrink-0 text-ui font-semibold tabular-nums",
						figureTone(own.api),
					)}
				>
					{wholePesoLabel(own.api)}
				</span>
			</span>
			<span className="flex items-center gap-2">
				{node.terminated ? (
					<span className={terminatedChip}>Terminated</span>
				) : null}
				<ShareBar className="h-1" part={own.api} total={total.api} />
				<span
					className={cn(
						shareLabel,
						"inline-flex items-baseline gap-2 whitespace-nowrap",
					)}
				>
					<span>{shareOf(own.api, total.api).label}</span>{" "}
					<span>{casesLabel(own.cases)}</span>
				</span>
			</span>
		</li>
	);
}

function CrownMark({ crown }: { crown: Crown | null }) {
	if (crown === null) return null;
	return (
		<span className="flex-none">
			<RankCrown place={crown.place} />
			{crown.tied ? <span className="sr-only">, tied</span> : null}
		</span>
	);
}

/** the agent's slice of the unit's sales, drawn; the printed share beside it is what gets read */
function ShareBar({
	part,
	total,
	className,
}: {
	part: number;
	total: number;
	className?: string;
}) {
	return (
		<Progress
			aria-hidden="true"
			className={cn(shareBar, "flex-1", className)}
			value={barValue(part, total)}
		/>
	);
}

/** a reversal can net an agent below nothing, and nothing over nothing is an empty bar */
const barValue = (part: number, total: number) =>
	total <= 0 ? 0 : Math.min(100, Math.max(0, (part / total) * 100));

const casesLabel = (cases: number) =>
	`${cases} ${Math.abs(cases) === 1 ? "case" : "cases"}`;

/** a zero fades against the figures that carry something */
const figureTone = (value: number) =>
	cn(value === 0 ? "text-(--text-placeholder)" : "text-foreground");

/** a name opens a to z, a figure opens at its largest */
const OPENS_AT: Record<SortKey, Sort["direction"]> = {
	name: "asc",
	api: "desc",
	cases: "desc",
};

/** the tree on one level, leaders and downlines alike */
function everyAgent(nodes: readonly ProductionNode[]): ProductionNode[] {
	const everyone: ProductionNode[] = [];
	const collect = (level: readonly ProductionNode[]) => {
		for (const node of level) {
			everyone.push(node);
			collect(node.directs);
		}
	};
	collect(nodes);
	return everyone;
}

/** a crowned place, and whether another agent holds it too */
interface Crown {
	place: CrownPlace;
	tied: boolean;
}

/**
 * who holds a crowned place, read off each agent's own figures rather than the drawn order: a press
 * on a column head reorders the rows and leaves the standing alone
 */
function crownedOn(
	agents: readonly ProductionNode[],
): ReadonlyMap<string, Crown> {
	const field = agents.map((node) => ({
		id: node.agentCode,
		value: node.own.api,
	}));
	const places = crownedPlaces(field);
	const crowns = new Map<string, Crown>();
	for (const { id, value } of field) {
		const place = places.get(id);
		if (place === undefined) continue;
		const level = field.filter((runner) => runner.value === value).length;
		crowns.set(id, { place, tied: level > 1 });
	}
	return crowns;
}

/** the agents in the pressed order; equal figures fall back to the name so the order never drifts */
function ordered(
	nodes: readonly ProductionNode[],
	sort: Sort,
): ProductionNode[] {
	const way = sort.direction === "asc" ? 1 : -1;
	return [...nodes].sort((a, b) => {
		if (sort.key === "name") return way * a.name.localeCompare(b.name);
		const delta = a.own[sort.key] - b.own[sort.key];
		return delta === 0 ? a.name.localeCompare(b.name) : way * delta;
	});
}
