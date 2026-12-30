import { useId, useState } from "react";
import { RankCrown } from "@/components/rank-crown";
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { ActivitySpan } from "@/home/activity-span.server";
import type { LoggedRow } from "@/home/logged-rank";
import { LOGGED_STEPS } from "@/home/sales-funnel";
import { cn } from "@/lib/utils";
import { COLLAPSED_ROWS, MoreAgentsRow } from "./more-agents-row";
import { SALES_STEP_LABEL } from "./sales-steps";
import { MemberAvatar } from "./team-rows";

/** one numeric column: the key it reads off a row's counts, and the word at its head */
interface AgentTableColumn<K extends string> {
	key: K;
	label: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const numberCell = cn("px-5 py-3 text-right text-ui font-regular tabular-nums");
// the agent column holds its place while the columns scroll past it on a phone. a row header, so
// the type role sits on a child: TableHead's own text-foreground would meet it in the plain cn
const agentCell = cn("sticky left-0 px-5 py-3");

/** the four steps the record carries, as the Sales tab heads them */
const LOGGED_COLUMNS = LOGGED_STEPS.map((step) => ({
	key: step,
	label: SALES_STEP_LABEL[step],
}));

export interface HomeAgentTableProps {
	/** the whole unit life to date, ranked on activities logged */
	activity: ActivitySpan;
	/** the agent the screen is narrowed to: their row drawn as the viewer's, and kept in view while collapsed */
	markedAgentCode?: string;
	className?: string;
}

/**
 * the Sales tab's agents over the unit's life to date, in rank order with crowns on the top three. its
 * columns are the four steps an activity can carry, so a unit event moves none of them
 */
export function HomeAgentTable({
	activity,
	markedAgentCode,
	className,
}: HomeAgentTableProps) {
	return (
		<AgentTable
			className={className}
			columns={LOGGED_COLUMNS}
			markedAgentCode={markedAgentCode}
			rows={activity.rows}
			totalLabel="The unit"
			unit={activity.unit}
		/>
	);
}

interface AgentTableProps<K extends string> {
	columns: readonly AgentTableColumn<K>[];
	/** rank order: the read's own */
	rows: readonly LoggedRow<Record<K, number>>[];
	/** the rows' column sums, drawn in the footer */
	unit: Record<K, number>;
	/** the footer row's own head: whose sums these are */
	totalLabel: string;
	markedAgentCode?: string;
	className?: string;
}

/** collapsed to the top three and a marked row ranked below them; a row under those opens the rest */
function AgentTable<K extends string>({
	columns,
	rows,
	unit,
	totalLabel,
	markedAgentCode,
	className,
}: AgentTableProps<K>) {
	const tableId = useId();
	const [expanded, setExpanded] = useState(false);
	const markedBelow = rows
		.slice(COLLAPSED_ROWS)
		.find((row) => row.agentCode === markedAgentCode);
	const collapsed = rows.slice(0, COLLAPSED_ROWS);
	if (markedBelow) collapsed.push(markedBelow);
	const hidden = rows.length - collapsed.length;
	const shown = expanded ? rows : collapsed;
	const span = columns.length + 1;

	return (
		<div className={cn("flex flex-col gap-3", className)}>
			<div className="overflow-hidden rounded-md bg-card frame">
				<Table
					aria-label="Unit activity"
					id={tableId}
					scrollLabel="Unit activity table"
				>
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead
								className={cn(headCell, "sticky left-0 bg-(--surface-muted)")}
							>
								Agent
							</TableHead>
							{columns.map((column) => (
								<TableHead
									className={cn(headCell, "text-right")}
									key={column.key}
								>
									{column.label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									className="px-5 py-3 text-note text-muted-foreground"
									colSpan={span}
								>
									No agents to show yet.
								</TableCell>
							</TableRow>
						) : null}
						{shown.map((row) => (
							<AgentRow
								columns={columns}
								isMarked={row.agentCode === markedAgentCode}
								key={row.agentCode}
								row={row}
							/>
						))}
						{hidden > 0 ? (
							<MoreAgentsRow
								expanded={expanded}
								hidden={hidden}
								onToggle={() => setExpanded(!expanded)}
								span={span}
								tableId={tableId}
							/>
						) : null}
					</TableBody>
					{rows.length === 0 ? null : (
						<TableFooter className="bg-(--surface-muted)">
							<TableRow>
								<TableHead
									className={cn(agentCell, "bg-(--surface-muted)")}
									scope="row"
								>
									<span className="text-ui font-semibold">{totalLabel}</span>
								</TableHead>
								{columns.map((column) => (
									<TableCell className={numberCell} key={column.key}>
										{unit[column.key]}
									</TableCell>
								))}
							</TableRow>
						</TableFooter>
					)}
				</Table>
			</div>
		</div>
	);
}

function AgentRow<K extends string>({
	row,
	columns,
	isMarked,
}: {
	row: LoggedRow<Record<K, number>>;
	columns: readonly AgentTableColumn<K>[];
	isMarked: boolean;
}) {
	const name = row.name ?? row.agentCode;
	const ground = cn(isMarked ? "bg-(--surface-muted)" : "bg-card");
	return (
		<TableRow
			aria-current={isMarked ? "true" : undefined}
			className={cn(isMarked && ground)}
		>
			{/* the sticky cell paints its own ground over the columns scrolling under it, so it repeats the row's */}
			<TableHead className={cn(agentCell, ground)} scope="row">
				<span className="flex items-center gap-2 text-ui">
					<MemberAvatar name={name} />
					{name}
					{row.crown === null ? null : (
						<span className="flex-none">
							<RankCrown place={row.crown} />
							{row.tied ? <span className="sr-only">, tied</span> : null}
						</span>
					)}
				</span>
			</TableHead>
			{columns.map((column) => (
				<TableCell className={numberCell} key={column.key}>
					{row.counts[column.key]}
				</TableCell>
			))}
		</TableRow>
	);
}
