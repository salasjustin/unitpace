import { ArrowUpIcon } from "lucide-react";
import { useId } from "react";
import {
	CartesianGrid,
	Line,
	LineChart,
	ReferenceArea,
	ReferenceLine,
	XAxis,
	YAxis,
} from "recharts";
import type { ChartMonth, DateSpan } from "@/carrier/performance.server";
import { monthLabel, shortDayLabel } from "@/components/agent/format";
import {
	compactPesoLabel,
	dayRangeLabel,
	monthYearLabel,
	wholePesoLabel,
} from "@/components/import/format";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

export interface ProductionChartProps {
	/** the section's heading, which also names the chart */
	title: string;
	/** january to december of the year the period ends in, whatever the toggle says */
	chart: readonly ChartMonth[];
	/** manila's year today, yyyy; a chart of any other year names its two lines by their years */
	currentYear: string;
	/** the monthly target in force, the team's or a head's; the badge sits above the scale, not on it */
	targetMonthly: number;
	/** the manila yyyy-mm the vertical rule marks */
	currentMonth: string;
	/** the line under the chart, where the screen carries one */
	footnote?: string | null;
	/** a custom period, whose months are shaded; null on month and year to date */
	range?: DateSpan | null;
}

/** the two lines' names: this year and last, or the years themselves on a chart of a past year */
function lineLabels(chart: readonly ChartMonth[], currentYear: string) {
	const year = chart[0]?.month.slice(0, 4) ?? currentYear;
	return year === currentYear
		? { api: "This year", lastYear: "Last year" }
		: { api: year, lastYear: String(Number(year) - 1) };
}

const NO_DATA = "No data";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const legendKey = cn(
	"flex items-center gap-1.5 text-caption text-muted-foreground",
);

/** issued api month by month, this year against last (spec/metrics.md §1, Monthly API chart) */
export function ProductionChart({
	title,
	chart,
	targetMonthly,
	currentMonth,
	currentYear,
	footnote,
	range = null,
}: ProductionChartProps) {
	const labels = lineLabels(chart, currentYear);
	const chartConfig = {
		api: { label: labels.api, color: "var(--chart-this-year)" },
		lastYear: { label: labels.lastYear, color: "var(--slate-400)" },
	} satisfies ChartConfig;
	const rows = chart.map((month, index) => ({
		index,
		label: monthLabel(month.month),
		api: month.api,
		lastYear: month.lastYear,
	}));
	const headingId = useId();
	const current = chart.findIndex((month) => month.month === currentMonth);
	const shaded = range === null ? null : shadedMonths(chart, range);

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-2">
			<div className="flex flex-wrap items-baseline gap-4">
				<h2 className="font-display text-h4" id={headingId}>
					{title}
				</h2>
				<span className="whitespace-nowrap text-caption text-muted-foreground">
					Jan–Dec
				</span>
			</div>

			<div className="flex flex-col gap-4.5 rounded-md bg-card p-6 shadow-(--ring-default)">
				<div className="flex flex-wrap items-baseline justify-end gap-4">
					<span className={legendKey}>
						<span
							aria-hidden="true"
							className="h-0.5 w-4 rounded-xs bg-(--chart-this-year)"
						/>
						{labels.api}
					</span>
					<span className={legendKey}>
						<span
							aria-hidden="true"
							className="w-4 border-(--slate-400) border-t-2 border-dashed"
						/>
						{labels.lastYear}
					</span>
					<span className="flex items-center gap-1 rounded-sm px-2 py-0.5 text-tab font-semibold text-(--slate-600) shadow-(--ring-strong)">
						Target {compactPesoLabel(targetMonthly)}
						<ArrowUpIcon aria-hidden="true" className="size-3.5" />
					</span>
				</div>
				{/* the list below is the reading; recharts' keyboard layer would be a nameless, ring-less tab stop */}
				<ChartContainer
					aria-hidden="true"
					className="aspect-[2/1] w-full sm:aspect-[4/1]"
					config={chartConfig}
				>
					<LineChart accessibilityLayer={false} data={rows}>
						<CartesianGrid stroke="var(--border-default)" vertical={false} />
						{/* a numeric axis over the month's index, not the category labels: a shade reaches half a
					    month either side of its points, where a category axis only reaches point to point */}
						<XAxis
							axisLine={false}
							dataKey="index"
							domain={[0, rows.length - 1]}
							tickFormatter={(index: number) =>
								rows[index]?.label.slice(0, 3) ?? ""
							}
							tickLine={false}
							tickMargin={8}
							ticks={rows.map((row) => row.index)}
							type="number"
						/>
						<YAxis
							axisLine={false}
							domain={yDomain(chart, targetMonthly)}
							tickFormatter={compactPesoLabel}
							tickLine={false}
						/>
						{shaded === null ? null : (
							<ReferenceArea
								fill="var(--surface-subtle)"
								fillOpacity={1}
								ifOverflow="hidden"
								x1={Math.max(0, shaded.first - 0.5)}
								x2={Math.min(rows.length - 1, shaded.last + 0.5)}
							/>
						)}
						{current === -1 ? null : (
							<ReferenceLine stroke="var(--border-strong)" x={current} />
						)}
						<ChartTooltip
							content={
								<ChartTooltipContent
									labelFormatter={(_, payload) => payload[0]?.payload.label}
									formatter={(value, name) => (
										<span className="flex flex-1 items-center justify-between gap-4">
											<span className="text-muted-foreground">
												{name === "lastYear" ? labels.lastYear : labels.api}
											</span>
											<span className="font-semibold">
												{typeof value === "number"
													? compactPesoLabel(value)
													: NO_DATA}
											</span>
										</span>
									)}
								/>
							}
						/>
						{/* a month nobody has reached yet is a gap, never a zero: the line is told not to bridge it */}
						<Line
							connectNulls={false}
							dataKey="lastYear"
							dot={false}
							// ChartTooltipContent skips its formatter unless the payload entry carries a name
							name="lastYear"
							stroke="var(--color-lastYear)"
							strokeDasharray="6 5"
							strokeWidth={2}
							type="linear"
						/>
						<Line
							connectNulls={false}
							dataKey="api"
							dot={false}
							name="api"
							stroke="var(--color-api)"
							strokeWidth={2}
							type="linear"
						/>
					</LineChart>
				</ChartContainer>
				{range === null ? null : (
					<p className="sr-only">
						The shaded months hold the range picked,{" "}
						{dayRangeLabel(range.start, range.end)}.
					</p>
				)}
				<ul className="sr-only">
					{chart.map((month) => (
						<li key={month.month}>
							{monthLabel(month.month)}: {lowerFirst(labels.api)}{" "}
							{figureOrNoData(month.api)}, {lowerFirst(labels.lastYear)}{" "}
							{figureOrNoData(month.lastYear)}
						</li>
					))}
				</ul>

				{footnote == null ? null : (
					<p className="text-note text-muted-foreground">{footnote}</p>
				)}
			</div>
		</section>
	);
}

/** the first and last of the chart's months the range reaches into; null where it reaches none */
function shadedMonths(
	chart: readonly ChartMonth[],
	range: DateSpan,
): { first: number; last: number } | null {
	const from = range.start.slice(0, 7);
	const to = range.end.slice(0, 7);
	const reached = chart.flatMap((month, index) =>
		month.month >= from && month.month <= to ? [index] : [],
	);
	const first = reached[0];
	const last = reached[reached.length - 1];
	return first === undefined || last === undefined ? null : { first, last };
}

/**
 * the value axis, from nothing. a chart of nothing but zeroes and gaps runs up to the target, or its
 * scale reads in single pesos; any figure leaves recharts' own scale
 */
export function yDomain(
	chart: readonly ChartMonth[],
	targetMonthly: number,
): [number, number] | undefined {
	const figures = chart.flatMap((month) => [month.api, month.lastYear]);
	return targetMonthly > 0 && figures.every((figure) => !figure)
		? [0, targetMonthly]
		: undefined;
}

const lowerFirst = (label: string) =>
	label.charAt(0).toLowerCase() + label.slice(1);

function figureOrNoData(api: number | null): string {
	return api === null ? NO_DATA : wholePesoLabel(api);
}

/**
 * what the two lines don't say for themselves: how far into the current month the figures run, and
 * where last year's line starts. both are read off the data rather than written down
 */
export function chartFootnote(
	chart: readonly ChartMonth[],
	currentMonth: string,
	asOf: string | null,
): string | null {
	const sentences: string[] = [];
	if (asOf !== null) {
		sentences.push(
			`${monthLabel(currentMonth)} runs to ${shortDayLabel(asOf)}.`,
		);
	}
	const earliest = chart.find((month) => month.lastYear !== null);
	if (earliest) {
		const year = Number(earliest.month.slice(0, 4)) - 1;
		sentences.push(
			`Last year starts at ${monthYearLabel(`${year}-${earliest.month.slice(5, 7)}`)}.`,
		);
	}
	return sentences.length === 0 ? null : sentences.join(" ");
}
