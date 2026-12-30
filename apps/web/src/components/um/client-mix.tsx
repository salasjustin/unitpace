import { type ReactNode, useId } from "react";
import { WARMTH_LABEL } from "@/components/agent/client-chips";
import { shareOf } from "@/components/agent/format";
import { Progress } from "@/components/ui/progress";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { ClientWarmth } from "@/db/schema";
import type {
	ClientMix,
	OccupationRow,
	WarmthRow,
} from "@/home/client-mix.server";
import { cn } from "@/lib/utils";
import { faint, NoReading } from "./target-reading";

export interface ClientMixCardsProps {
	/** what the unit learns from the clients its agents put in the funnel */
	clients: ClientMix;
	className?: string;
}

/**
 * the two cards under the Sales tab's funnel. both are counts and words off the client record — a
 * warmth, an occupation, a reached-closed flag — and neither read reaches the person behind them
 */
export function ClientMixCards({ clients, className }: ClientMixCardsProps) {
	// a step under the gap between the page's own sections, so the pair reads as one
	return (
		<div className={cn("grid items-start gap-4 lg:grid-cols-2", className)}>
			<WarmthCard noWarmth={clients.noWarmth} warmth={clients.warmth} />
			<OccupationCard occupations={clients.occupations} />
		</div>
	);
}

/** a heading over a card of its own, as the board draws this pair */
function MixCard({
	title,
	note,
	children,
}: {
	title: string;
	/** what the card reads, beside its heading */
	note?: string;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
				<h2 className="font-display text-h4" id={titleId}>
					{title}
				</h2>
				{note === undefined ? null : (
					<span className="text-subtle text-muted-foreground">{note}</span>
				)}
			</div>
			<section
				aria-labelledby={titleId}
				className="flex flex-1 flex-col overflow-hidden rounded-md bg-card frame"
			>
				{children}
			</section>
		</div>
	);
}

function WarmthCard({
	warmth,
	noWarmth,
}: {
	warmth: WarmthRow[];
	noWarmth: number;
}) {
	return (
		<MixCard note="How many clients in the funnel closed" title="Cold or warm">
			<div className="flex flex-col gap-3.5 p-5">
				{warmth.map((row) => (
					<WarmthReading key={row.warmth} row={row} />
				))}
				{noWarmth === 0 ? null : (
					// neither cold nor warm: a card of two rows that left them out would misreport the unit
					<p className="text-caption text-muted-foreground">
						{`${noWarmth} not recorded`}
					</p>
				)}
			</div>
		</MixCard>
	);
}

// warm is the deeper of the two, so the rows read apart by lightness and not by hue alone.
// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const warmthFill: Record<ClientWarmth, string> = {
	warm: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-900)"),
	cold: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-500)"),
};

function WarmthReading({ row }: { row: WarmthRow }) {
	const reading = row.closeRate === null ? null : shareOf(row.closeRate, 100);
	return (
		<div className="flex flex-col gap-1.5">
			<p className="flex items-baseline justify-between gap-2 text-ui">
				<span>{WARMTH_LABEL[row.warmth]}</span>
				<span
					className={cn(
						"tabular-nums",
						(reading === null || reading.faint) && faint,
					)}
				>
					{reading === null ? <NoReading /> : reading.label}
				</span>
			</p>
			{/* the share is the figure beside it, so the bar is drawn for the eye alone */}
			<Progress
				aria-hidden="true"
				className={cn("h-2 bg-(--surface-track-alt)", warmthFill[row.warmth])}
				value={row.closeRate ?? 0}
			/>
		</div>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const numberCell = cn("px-5 py-3 text-right text-ui font-regular tabular-nums");
// the word wraps rather than widening the row: a long occupation is the one thing here that could
// push a phone into a sideways scroll
const wordCell = cn("px-5 py-3 whitespace-normal");

function OccupationCard({ occupations }: { occupations: OccupationRow[] }) {
	return (
		<MixCard title="By occupation">
			{occupations.length === 0 ? (
				<p className="px-5 py-4 text-note text-muted-foreground">
					No clients in the funnel yet.
				</p>
			) : (
				<Table aria-label="Clients by occupation">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={headCell}>Occupation</TableHead>
							{/* a booking alone puts nobody here, so these are not every client the agent holds */}
							<TableHead className={cn(headCell, "text-right")}>
								In the funnel
							</TableHead>
							<TableHead className={cn(headCell, "text-right")}>
								Closed
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{occupations.map((row) => (
							<TableRow key={row.occupation ?? ""}>
								<TableHead className={wordCell} scope="row">
									<span className="text-ui">
										{row.occupation ?? "Not recorded"}
									</span>
								</TableHead>
								<TableCell className={numberCell}>{row.clients}</TableCell>
								<TableCell className={numberCell}>{row.closed}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</MixCard>
	);
}
