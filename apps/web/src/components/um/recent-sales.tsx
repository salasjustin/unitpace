import { useEffect, useId, useRef, useState } from "react";
import type { RecentSalesPage } from "@/carrier/issued-sales.server";
import { longDayLabel } from "@/components/agent/format";
import { FieldMessage } from "@/components/form/field-message";
import { pesoLabel } from "@/components/import/format";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface RecentSalesProps {
	/** every page read so far, newest first, and where the next would start */
	recentSales: RecentSalesPage;
	/** reads the next page onto the list; rejects when the read fails, leaving the list as it was */
	onLoadMore: () => Promise<void>;
	className?: string;
}

export const LOAD_MORE_FAILED = "More sales didn’t load. Try again.";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3 whitespace-nowrap");
const figureCell = cn(cell, "text-right tabular-nums");
const card = cn("rounded-md bg-card frame");
const rowFocus = cn(
	"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus-ring)",
);

/** the unit's nap ledger one issued row at a time, newest first (decisions.md, 2026-09-25) */
export function RecentSales({
	recentSales,
	onLoadMore,
	className,
}: RecentSalesProps) {
	const titleId = useId();
	const refusalId = useId();
	const [loading, setLoading] = useState(false);
	const [refused, setRefused] = useState(false);
	// a fresh object per load, so a second load landing on the same index still moves focus
	const [landing, setLanding] = useState<{ at: number } | null>(null);
	const landingRow = useRef<HTMLTableRowElement>(null);
	const { rows, next } = recentSales;

	// the press that read the last page takes its button away; focus goes on to the first row it brought
	useEffect(() => {
		if (landing !== null) landingRow.current?.focus();
	}, [landing]);

	const loadMore = async () => {
		if (loading) return;
		const shown = rows.length;
		setLoading(true);
		setRefused(false);
		try {
			await onLoadMore();
			setLanding({ at: shown });
		} catch {
			setRefused(true);
		} finally {
			setLoading(false);
		}
	};

	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			<h2 className="font-display text-h4" id={titleId}>
				Issued sales
			</h2>
			{rows.length === 0 ? (
				<p className={cn(card, "px-5 py-4 text-note text-muted-foreground")}>
					No issued sales yet.
				</p>
			) : (
				<div className={cn(card, "overflow-hidden")}>
					<Table aria-label="Issued sales" scrollLabel="Issued sales table">
						<TableHeader className="bg-(--surface-muted) text-caption">
							<TableRow>
								<TableHead className={headCell}>Date</TableHead>
								<TableHead className={headCell}>Agent</TableHead>
								<TableHead className={headCell}>Plan</TableHead>
								<TableHead className={cn(headCell, "text-right")}>
									Cases
								</TableHead>
								<TableHead className={cn(headCell, "text-right")}>
									API
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((row, index) => {
								const lands = landing?.at === index;
								return (
									<TableRow
										className={rowFocus}
										// a nap row carries no id here; the list only grows at its end or starts over, so a position is a row
										key={index}
										ref={lands ? landingRow : undefined}
										tabIndex={lands ? -1 : undefined}
									>
										<TableCell className={cn(cell, "text-subtle")}>
											{longDayLabel(row.date)}
										</TableCell>
										<TableCell className={cn(cell, "text-ui")}>
											{row.agentName}
										</TableCell>
										<TableCell
											className={cn(cell, "text-subtle text-muted-foreground")}
										>
											{row.planLabel}
										</TableCell>
										<TableCell className={cn(figureCell, "text-subtle")}>
											{row.cases}
										</TableCell>
										<TableCell
											className={cn(figureCell, "text-ui font-semibold")}
										>
											{pesoLabel(row.api)}
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</div>
			)}
			{next === null ? null : (
				<div className="flex flex-col items-start gap-1.5">
					<Button
						aria-busy={loading}
						aria-describedby={refused ? refusalId : undefined}
						aria-disabled={loading}
						className="aria-disabled:opacity-(--overlay-disabled)"
						onClick={loadMore}
						type="button"
						variant="outline"
					>
						{/* the role sits on a child: the vendored button's own text-sm would outlive it */}
						<span className="text-ui">
							{loading ? "Loading…" : "Load more"}
						</span>
					</Button>
					{/* mounted and rendered while empty: a region that appears holding its text is read by nobody */}
					<div role="alert">
						{refused ? (
							<FieldMessage id={refusalId}>{LOAD_MORE_FAILED}</FieldMessage>
						) : null}
					</div>
				</div>
			)}
		</section>
	);
}
