import { type HierarchyPointNode, hierarchy, tree } from "d3-hierarchy";
import { linkVertical } from "d3-shape";
import { useLayoutEffect, useMemo, useRef } from "react";
import type {
	Figures,
	Production,
	ProductionNode,
} from "@/carrier/performance.server";
import { compactPesoLabel, wholePesoLabel } from "@/components/import/format";
import { cn } from "@/lib/utils";

export interface ProductionRootsProps {
	/** the same tree and unit total the table reads; the period toggle has already chosen them */
	production: Production;
	className?: string;
}

/** the unit, drawn as the root the top level hangs from */
interface UnitDatum {
	unit: Figures;
	directs: ProductionNode[];
}

type Datum = UnitDatum | ProductionNode;

const isUnit = (datum: Datum): datum is UnitDatum => "unit" in datum;

// the canvas's drawn geometry (design/canvas, Production proposed): the token file holds no chart
// sizes, so these are the artboard's own numbers
const COLUMN = 104;
const LEVEL = 130;
const UNIT_TOP = 22;
const UNIT_W = 132;
/** the room either side of the outermost dots: half the unit's pill, which also clears a name */
const EDGE = UNIT_W / 2;
const UNIT_H = 36;
const MAX_DOT = 26;
/** a dot never shrinks past this, so the smallest seller still reads as a dot beside a ₱0 ring */
const MIN_DOT = 5;
const MAX_LINK = 12;
const MIN_LINK = 1.5;
const NAME_GAP = 16;
const TEAM_GAP = 15;
/** the room under the deepest name, and under a leader's team line when one is written */
const FOOT = 12;

export interface RootsPerson {
	agentCode: string;
	/** the first word of the name: the dots sit a column apart and a full name overruns it */
	label: string;
	x: number;
	y: number;
	r: number;
	depth: number;
	/** nothing issued, or netted below nothing: a dashed ring in place of a dot */
	ring: boolean;
	terminated: boolean;
	/** a leader's team total, written under their name; null for anyone who leads nobody */
	team: number | null;
}

export interface RootsLink {
	key: string;
	d: string;
	width: number;
	/** nothing flows up it */
	dashed: boolean;
}

export interface RootsLayout {
	width: number;
	height: number;
	unit: { x: number; y: number; total: number };
	people: RootsPerson[];
	links: RootsLink[];
}

const link = linkVertical();

/** where every dot, line and label of the tree sits, and how big each is */
export function layoutRoots({ tree: top, total }: Production): RootsLayout {
	const root = tree<Datum>()
		.nodeSize([COLUMN, LEVEL])
		.separation((a, b) => (a.parent === b.parent ? 1 : 1.25))(
		hierarchy<Datum>({ unit: total, directs: top }, (datum) => datum.directs),
	);

	const nodes = root.descendants();
	const persons = nodes.flatMap((node) =>
		isUnit(node.data) ? [] : [{ node, data: node.data }],
	);
	const maxOwn = Math.max(0, ...persons.map(({ data }) => data.own.api));
	const maxFlow = Math.max(0, ...persons.map(({ data }) => data.subtree.api));
	const minX = Math.min(...nodes.map((node) => node.x));
	const maxX = Math.max(...nodes.map((node) => node.x));
	const left = EDGE - minX;
	const unitY = UNIT_TOP + UNIT_H / 2;

	const radius = (api: number) =>
		api <= 0 || maxOwn <= 0
			? MIN_DOT
			: Math.max(MIN_DOT, MAX_DOT * Math.sqrt(api / maxOwn));

	const at = new Map<Datum, RootsPerson>();
	const people = persons.map(({ node, data }): RootsPerson => {
		const person: RootsPerson = {
			agentCode: data.agentCode,
			label: data.name.split(/\s+/)[0] ?? data.name,
			x: node.x + left,
			y: node.y + unitY,
			r: radius(data.own.api),
			depth: node.depth,
			ring: data.own.api <= 0,
			terminated: data.terminated,
			team: data.directs.length > 0 ? data.subtree.api : null,
		};
		at.set(data, person);
		return person;
	});

	const links = persons.map(({ node, data }): RootsLink => {
		const child = at.get(data) as RootsPerson;
		const parent = node.parent as HierarchyPointNode<Datum>;
		const from = at.get(parent.data);
		const start: [number, number] = from
			? [from.x, from.y + from.r]
			: [parent.x + left, UNIT_TOP + UNIT_H];
		const flow = data.subtree.api;
		const dashed = flow <= 0 || maxFlow <= 0;
		return {
			key: data.agentCode,
			d: link({ source: start, target: [child.x, child.y] }) ?? "",
			width: dashed
				? MIN_LINK
				: Math.max(MIN_LINK, (MAX_LINK * flow) / maxFlow),
			dashed,
		};
	});

	const bottom = Math.max(
		UNIT_TOP + UNIT_H,
		...people.map(
			(person) =>
				person.y + person.r + NAME_GAP + (person.team === null ? 0 : TEAM_GAP),
		),
	);

	return {
		width: maxX - minX + 2 * EDGE,
		height: bottom + FOOT,
		unit: { x: root.x + left, y: UNIT_TOP, total: total.api },
		people,
		links,
	};
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const flowLine = cn("fill-none stroke-(--border-strong)");
const dryLine = cn("fill-none stroke-(--border-default)");

/** a ring's dashes greyed like a terminated person's dot, so ₱0 alone never reads as active */
const ringInk = (person: RootsPerson) =>
	cn(
		"fill-(--surface-card)",
		person.terminated ? "stroke-(--slate-300)" : "stroke-(--text-placeholder)",
	);

/** the dot's fill: the top level darkest, deeper levels a step lighter, the terminated greyed */
const dotFill = (person: RootsPerson) =>
	cn(
		person.terminated
			? "fill-(--slate-300)"
			: person.depth === 1
				? "fill-(--slate-900)"
				: "fill-(--slate-500)",
	);

const nameInk = (person: RootsPerson) =>
	cn(
		"text-caption",
		person.depth === 1 ? "font-semibold" : "font-medium",
		person.ring || person.terminated
			? "fill-(--text-placeholder)"
			: "fill-(--text-primary)",
	);

const CAPTION =
	"Each dot is a person, sized by their own sales. Lines are as thick as the team total flowing up them. Dashed: ₱0 or less.";

/**
 * the team tree as roots: the unit at the top, a dot per person sized by their own sales, each line
 * as thick as the team total flowing up it. only the unit's and each leader's total are written
 */
export function ProductionRoots({
	production,
	className,
}: ProductionRootsProps) {
	const layout = useMemo(() => layoutRoots(production), [production]);
	const scroller = useRef<HTMLDivElement>(null);
	// a broad unit draws wider than the panel: open on the unit, not the far-left branch. a new layout
	// is a new period's tree; the panel mounting is the visual tab being shown
	useLayoutEffect(() => {
		const box = scroller.current;
		if (box === null) return;
		box.scrollLeft = Math.max(0, layout.unit.x - box.clientWidth / 2);
	}, [layout]);
	const anyTerminated = layout.people.some((person) => person.terminated);

	return (
		<div className={cn("flex flex-col gap-3", className)}>
			<p className="text-caption font-regular text-muted-foreground">
				{CAPTION}
				{anyTerminated ? " Grey: terminated." : null}
			</p>
			{/* drawn at its own size and scrolled sideways when wide, so a broad unit keeps legible names */}
			<div className="overflow-x-auto" ref={scroller}>
				<svg
					aria-label="Team tree: unit at the top; each person a dot sized by their own sales; lines as thick as the team total they carry"
					className="mx-auto block"
					height={layout.height}
					role="img"
					viewBox={`0 0 ${layout.width} ${layout.height}`}
					width={layout.width}
				>
					{layout.links.map((line) => (
						<path
							className={line.dashed ? dryLine : flowLine}
							d={line.d}
							key={line.key}
							strokeDasharray={line.dashed ? "3 4" : undefined}
							strokeLinecap="round"
							strokeWidth={line.width}
						/>
					))}
					<g data-unit="">
						<rect
							className="fill-(--surface-solid)"
							height={UNIT_H}
							rx={UNIT_H / 2}
							width={UNIT_W}
							x={layout.unit.x - UNIT_W / 2}
							y={layout.unit.y}
						/>
						<text
							className="fill-(--text-on-solid) text-note font-semibold"
							dominantBaseline="central"
							textAnchor="middle"
							x={layout.unit.x}
							y={layout.unit.y + UNIT_H / 2}
						>
							Unit · {compactPesoLabel(layout.unit.total)}
						</text>
					</g>
					{layout.people.map((person) => (
						<g data-agent-code={person.agentCode} key={person.agentCode}>
							{person.ring ? (
								<circle
									className={ringInk(person)}
									cx={person.x}
									cy={person.y}
									data-ring=""
									r={person.r}
									strokeDasharray="2 2"
									strokeWidth={MIN_LINK}
								/>
							) : (
								<circle
									className={dotFill(person)}
									cx={person.x}
									cy={person.y}
									r={person.r}
								/>
							)}
							<text
								className={nameInk(person)}
								textAnchor="middle"
								x={person.x}
								y={person.y + person.r + NAME_GAP}
							>
								{person.label}
							</text>
							{person.team === null ? null : (
								<text
									className="fill-(--text-muted) text-tab font-regular"
									data-team=""
									textAnchor="middle"
									x={person.x}
									y={person.y + person.r + NAME_GAP + TEAM_GAP}
								>
									team {compactPesoLabel(person.team)}
								</text>
							)}
						</g>
					))}
				</svg>
			</div>
			<ul aria-label="Team tree" className="sr-only">
				<li>
					Unit, {wholePesoLabel(production.total.api)}
					<PeopleList nodes={production.tree} />
				</li>
			</ul>
		</div>
	);
}

/** the tree's reading for a screen reader: each person, their own sales, their team where they lead */
function PeopleList({ nodes }: { nodes: readonly ProductionNode[] }) {
	if (nodes.length === 0) return null;
	return (
		<ul>
			{nodes.map((node) => (
				<li key={node.agentCode}>
					{node.name}, own sales {wholePesoLabel(node.own.api)}
					{node.directs.length > 0
						? `, team ${wholePesoLabel(node.subtree.api)}`
						: null}
					{node.terminated ? ", terminated" : null}
					<PeopleList nodes={node.directs} />
				</li>
			))}
		</ul>
	);
}
