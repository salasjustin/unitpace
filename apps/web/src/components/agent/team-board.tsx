import { EllipsisVerticalIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { PerformanceScope } from "@/carrier/performance.server";
import { placeWords } from "@/components/challenge/format";
import { caseCount, wholePesoLabel } from "@/components/import/format";
import { RankCrown } from "@/components/rank-crown";
import { Button } from "@/components/ui/button";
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
import { MemberAvatar } from "@/components/um/team-rows";
import { useMdUp } from "@/lib/use-md-up";
import { cn } from "@/lib/utils";
import type {
	Leaderboard,
	ProductionBoardRow,
} from "@/rank/leaderboard.server";
import { shareOf } from "./format";

export interface TeamBoardProps {
	/** the board, already ranked and in draw order: nothing is re-sorted or re-placed here */
	leaderboard: Leaderboard;
	/** the unit's name, which heads the board and names its table */
	unitName: string;
	/** the period the board covers, which the level caption names */
	scope: PerformanceScope;
	className?: string;
}

const levelCaption = {
	month:
		"Nothing has been issued this month yet, so the whole unit is level and no crown is given.",
	year: "Nothing has been issued this year yet, so the whole unit is level and no crown is given.",
	custom:
		"Nothing was issued in this range, so the whole unit is level and no crown is given.",
} satisfies Record<PerformanceScope, string>;

/** how many rows lead the board before the rest fold away */
const TOP = 3;

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const edge = cn("px-3.5 md:px-5");
const headCell = cn(edge, "text-muted-foreground");
const cell = cn(edge, "py-2.5 whitespace-nowrap");
const footCell = cn(
	edge,
	"h-auto py-3 whitespace-nowrap text-ui font-semibold",
);
// the desktop's column; a phone carries the count under the money instead
const casesColumn = cn("text-right max-md:hidden");
const pill = cn(
	"flex-none whitespace-nowrap rounded-pill px-2 py-0.5 text-caption font-semibold",
);
const youPill = cn(pill, "bg-primary text-primary-foreground");
const unitManagerPill = cn(pill, "bg-secondary text-(--text-subtle)");
const shareBar = cn(
	"flex-1 rounded-(--radius-track) max-md:hidden [&>[data-slot=progress-indicator]]:bg-(--slate-700)",
);
const aside = cn(
	"text-caption font-regular text-muted-foreground tabular-nums md:min-w-8 md:justify-end",
);
// the row a Show all press lands focus on is no tab stop, so it takes the focus colour as an outline
const landing = cn(
	"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus-ring)",
);

/**
 * the unit's issued-sales board. collapsed, it keeps the top three, every crown and the viewer's own
 * row, and a hidden-agents row stands where the rest sit; any Show all opens the whole board
 */
export function TeamBoard({
	leaderboard,
	unitName,
	scope,
	className,
}: TeamBoardProps) {
	const headingId = useId();
	const rowId = useId();
	const bodyId = useId();
	// the row that took the pressed Show all's place, which focus moves to; null while collapsed
	const [revealedAt, setRevealedAt] = useState<string | null>(null);
	const { production, total } = leaderboard;
	const lines =
		revealedAt === null
			? collapsed(production)
			: production.map((row) => ({ kind: "row" as const, row }));
	const level = production.every((row) => row.crown === null);
	const idOf = (row: ProductionBoardRow) => `${rowId}-${row.id}`;
	// the gap row spans the columns drawn, or table-fixed grows a phantom one below md beside Cases
	const columns = useMdUp() ? 3 : 2;

	useEffect(() => {
		if (revealedAt !== null) document.getElementById(revealedAt)?.focus();
	}, [revealedAt]);

	return (
		<section
			aria-labelledby={headingId}
			className={cn("flex flex-col gap-2", className)}
		>
			<div className="flex flex-col gap-1">
				<h2 className="font-display text-h4" id={headingId}>
					{unitName}
				</h2>
				{level ? (
					<p className="text-caption text-muted-foreground">
						{levelCaption[scope]}
					</p>
				) : null}
			</div>
			<div className="overflow-hidden rounded-md bg-card frame">
				<Table aria-label={unitName} className="table-fixed">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={headCell}>Agent</TableHead>
							<TableHead
								className={cn(
									headCell,
									level ? "w-24 md:w-2/5" : "w-2/5",
									"max-md:text-right",
								)}
							>
								Issued sales
							</TableHead>
							<TableHead className={cn(headCell, casesColumn, "w-14")}>
								Cases
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody id={bodyId}>
						{lines.map((line) =>
							line.kind === "row" ? (
								<BoardRow
									id={idOf(line.row)}
									key={line.row.id}
									row={line.row}
									total={total.api}
								/>
							) : (
								<HiddenRow
									columns={columns}
									controls={bodyId}
									count={line.count}
									key={`gap-${line.first.id}`}
									onShowAll={() => setRevealedAt(idOf(line.first))}
								/>
							),
						)}
					</TableBody>
					<TableFooter className="bg-(--surface-muted)">
						<TableRow>
							<TableHead className={footCell} scope="row">
								Unit total
							</TableHead>
							<TableCell className={cn(footCell, "max-md:text-right")}>
								<span className="flex flex-col gap-px tabular-nums max-md:items-end">
									{wholePesoLabel(total.api)}
									<span className="text-caption font-regular text-muted-foreground md:hidden">
										{caseCount(total.cases)}
									</span>
								</span>
							</TableCell>
							<TableCell className={cn(footCell, casesColumn, "tabular-nums")}>
								{total.cases}
							</TableCell>
						</TableRow>
					</TableFooter>
				</Table>
			</div>
		</section>
	);
}

type Line =
	| { kind: "row"; row: ProductionBoardRow }
	| { kind: "gap"; count: number; first: ProductionBoardRow };

/**
 * the top three, every crowned row a tie carries past them, and the viewer's own row where they sit
 * below, with the rows between folded into one hidden-agents line wherever they fall
 */
function collapsed(rows: readonly ProductionBoardRow[]): Line[] {
	const lines: Line[] = [];
	for (const [index, row] of rows.entries()) {
		if (index < TOP || row.crown !== null || row.isViewer) {
			lines.push({ kind: "row", row });
			continue;
		}
		const last = lines.at(-1);
		if (last?.kind === "gap") last.count += 1;
		else lines.push({ kind: "gap", count: 1, first: row });
	}
	return lines;
}

function BoardRow({
	row,
	total,
	id,
}: {
	row: ProductionBoardRow;
	/** the unit's issued api, which every share is of */
	total: number;
	/** where a Show all press lands focus */
	id: string;
}) {
	const share = total === 0 ? null : shareOf(row.api, total);
	const faded = row.api === 0 && "text-(--text-placeholder)";
	return (
		<TableRow className={cn(row.isViewer && "bg-(--surface-muted)")}>
			<TableHead
				className={cn(cell, landing, "h-auto")}
				id={id}
				scope="row"
				tabIndex={-1}
			>
				{/* photo · name · crown (design-system.md §Ranking rows): no place is printed, so an
				    uncrowned row says its place to a screen reader alone, and a tie only there */}
				<span className="flex min-w-0 items-center gap-1.5 text-ui md:gap-2">
					<MemberAvatar name={row.name} />
					<span className="truncate">{row.name}</span>
					{row.crown === null ? null : (
						<span className="flex-none">
							<RankCrown place={row.crown} />
						</span>
					)}
					<span className="sr-only">
						{row.crown === null
							? placeWords(row.place, row.sharedPlace)
							: row.sharedPlace
								? ", tied"
								: null}
					</span>
					{row.isViewer ? <span className={youPill}>You</span> : null}
					{row.isUnitManager ? (
						<span className={unitManagerPill}>Unit manager</span>
					) : null}
				</span>
			</TableHead>
			<TableCell className={cell}>
				<span className="flex items-center gap-2.5 max-md:flex-col max-md:items-end max-md:gap-px">
					<span
						className={cn(
							"text-ui font-semibold tabular-nums md:min-w-16",
							faded,
						)}
					>
						{wholePesoLabel(row.api)}
					</span>
					{share === null ? null : (
						<Progress
							aria-hidden="true"
							className={shareBar}
							value={barValue(row.api, total)}
						/>
					)}
					<span
						className={cn(
							aside,
							"inline-flex items-baseline gap-2",
							share?.faint && "md:text-(--text-placeholder)",
						)}
					>
						{share === null ? null : (
							<>
								<span>{share.label}</span>{" "}
							</>
						)}
						<span className="md:hidden">{caseCount(row.cases)}</span>
					</span>
				</span>
			</TableCell>
			<TableCell
				className={cn(cell, casesColumn, "text-ui tabular-nums", faded)}
			>
				{row.cases}
			</TableCell>
		</TableRow>
	);
}

/** the rows folded away at one spot on the board, and the press that opens every one */
function HiddenRow({
	count,
	columns,
	controls,
	onShowAll,
}: {
	count: number;
	/** how many columns the board draws at this width */
	columns: number;
	/** the board's body, which the press opens in full */
	controls: string;
	onShowAll: () => void;
}) {
	return (
		<TableRow className="hover:bg-transparent">
			<TableCell className={cn(edge, "py-2")} colSpan={columns}>
				<span className="flex items-center gap-2">
					{/* the avatar's width, so the icon sits in the column the names start at */}
					<span className="grid size-5 flex-none place-items-center">
						<EllipsisVerticalIcon
							aria-hidden="true"
							className="size-4 text-(--slate-400)"
						/>
					</span>
					<span className="mr-auto text-subtle text-muted-foreground">
						{count} more {count === 1 ? "agent" : "agents"}
					</span>
					<Button
						aria-controls={controls}
						aria-expanded={false}
						onClick={onShowAll}
						size="sm"
						variant="outline"
					>
						Show all
					</Button>
				</span>
			</TableCell>
		</TableRow>
	);
}

/** a reversal can net an agent below nothing, and nothing over nothing is an empty bar */
const barValue = (part: number, total: number) =>
	total <= 0 ? 0 : Math.min(100, Math.max(0, (part / total) * 100));
