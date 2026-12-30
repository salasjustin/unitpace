import type { ReactNode } from "react";
import { compactPesoLabel, wholePesoLabel } from "@/components/import/format";
import { Progress } from "@/components/ui/progress";
import { printedPercent } from "@/lib/percent";
import { cn } from "@/lib/utils";
import type { Pace } from "./pace";

/**
 * a figure with nothing to divide by has no reading, which is not a reading of zero. the dash is
 * drawn for the eye alone; a screen reader hears the words
 */
export function NoReading() {
	return (
		<>
			<span aria-hidden="true">—</span>
			<span className="sr-only">no reading</span>
		</>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
export const faint = cn("text-(--text-placeholder)");
export const figureNote = cn(
	"text-tab font-regular text-muted-foreground sm:text-caption sm:font-regular",
);
const paceMarker = cn(
	"absolute -inset-y-1 h-auto rounded-none bg-transparent [&>[data-slot=progress-indicator]]:border-(--slate-500) [&>[data-slot=progress-indicator]]:border-r-2 [&>[data-slot=progress-indicator]]:bg-transparent",
);

/** Production's headline draws the reading at page size; Home's glance of it draws it smaller */
export type TargetReadingSize = "page" | "glance";

const sizes = {
	page: {
		headline: cn("gap-x-3.5 gap-y-1"),
		figure: cn("text-h1"),
		target: cn("text-subtle sm:text-large sm:font-regular"),
		share: cn("text-h3 font-bold sm:text-h2 sm:font-bold"),
		track: cn("gap-1.5 lg:gap-2"),
		bar: cn("h-2.5 lg:h-3"),
	},
	glance: {
		headline: cn("gap-x-3 gap-y-1"),
		figure: cn("text-h2 font-bold"),
		target: cn("text-note"),
		share: cn("text-h3 font-bold"),
		track: cn("gap-2"),
		bar: cn("h-3"),
	},
} satisfies Record<TargetReadingSize, Record<string, string>>;

/** whose target the reading is against: the unit's, or the agent's own per-agent figure */
export type TargetOwner = "team" | "own";

const targetWords = {
	team: { printed: "team target", bar: "the team target" },
	own: { printed: "target", bar: "your target" },
} satisfies Record<TargetOwner, { printed: string; bar: string }>;

/** issued sales against the period's target: the figure, the share, one bar and where pace sits on it */
export function TargetReading({
	issued,
	target,
	pace,
	size = "page",
	whose = "team",
}: {
	issued: number;
	target: number;
	pace: Pace;
	size?: TargetReadingSize;
	whose?: TargetOwner;
}) {
	const { reached, toGo, onPace } = pace;
	const drawn = sizes[size];
	const words = targetWords[whose];
	return (
		<>
			<div className={cn("flex flex-wrap items-baseline", drawn.headline)}>
				<span className={cn("font-display tabular-nums", drawn.figure)}>
					{compactPesoLabel(issued)}
				</span>
				<span
					className={cn(
						"order-last basis-full text-muted-foreground sm:order-none sm:basis-auto",
						drawn.target,
					)}
				>
					of {wholePesoLabel(target)} {words.printed}
				</span>
				<span
					className={cn(
						"ml-auto font-display tabular-nums",
						drawn.share,
						reached === null && faint,
					)}
				>
					{reached === null ? <NoReading /> : `${printedPercent(reached)}%`}
				</span>
			</div>
			<div className={cn("flex flex-col", drawn.track)}>
				<div className="relative">
					<Progress
						aria-hidden={reached === null ? true : undefined}
						aria-label={`Issued sales against ${words.bar}`}
						aria-valuetext={
							reached === null
								? undefined
								: `${printedPercent(reached)}% of the target`
						}
						className={cn("rounded-(--radius-track)", drawn.bar)}
						value={reached === null ? 0 : Math.min(100, Math.max(0, reached))}
					/>
					{onPace === null ? null : (
						// the marker is the right edge of a second, empty bar run to the span elapsed; the
						// primitive places it, where an inline position would sit outside the design gate
						<Progress
							aria-hidden="true"
							className={paceMarker}
							data-pace=""
							value={onPace.at}
						/>
					)}
				</div>
				{target === 0 ? null : (
					<div className="flex flex-wrap justify-between gap-x-3 text-caption font-regular text-muted-foreground">
						<span className="flex flex-wrap gap-x-3">
							<span>{compactPesoLabel(toGo)} to go</span>
							{onPace === null ? null : (
								<>
									{" "}
									<span>{daysLeftLabel(onPace.daysLeft)}</span>
								</>
							)}
						</span>
						{onPace === null ? null : (
							<span className="text-(--text-subtle)">
								On pace: {compactPesoLabel(onPace.amount)}
							</span>
						)}
					</div>
				)}
			</div>
		</>
	);
}

/** issued sales alone, where the period is read against no target: a custom range */
export function IssuedFigure({ issued }: { issued: number }) {
	return (
		<span className={cn("font-display tabular-nums", sizes.page.figure)}>
			{compactPesoLabel(issued)}
		</span>
	);
}

/** `1 day left` / `15 days left` */
const daysLeftLabel = (days: number) =>
	`${days} ${days === 1 ? "day" : "days"} left`;

/**
 * one of the strip under the headline. a long label shortens on the phone and keeps its whole name
 * for a screen reader
 */
export function StripFigure({
	label,
	short,
	value,
	aside,
	below,
}: {
	label: string;
	short?: string;
	/** a count as printed, or an average that is null with nothing to divide by */
	value: string | number | null;
	/** words read on after the figure, on its line */
	aside?: ReactNode;
	/** lines under the figure */
	below?: ReactNode;
}) {
	const printed =
		value === null ? (
			<NoReading />
		) : typeof value === "number" ? (
			compactPesoLabel(value)
		) : (
			value
		);
	return (
		<div className="flex flex-col gap-0.5 not-first:border-border not-first:border-l not-first:pl-3 sm:not-first:pl-5">
			<dt className={figureNote}>
				{short === undefined ? (
					label
				) : (
					<>
						<span aria-hidden="true" className="sm:hidden">
							{short}
						</span>
						<span className="max-sm:sr-only">{label}</span>
					</>
				)}
			</dt>
			<dd
				className={cn(
					"font-display text-large tabular-nums sm:text-h4",
					value === null && faint,
				)}
			>
				{printed}
				{aside === undefined ? null : (
					<>
						{" "}
						<span className="whitespace-nowrap font-sans text-caption font-regular text-muted-foreground">
							{aside}
						</span>
					</>
				)}
			</dd>
			{below}
		</div>
	);
}
