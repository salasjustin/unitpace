import { type ReactNode, useId } from "react";
import type { SalesByPlan } from "@/carrier/performance.server";
import { shareOf } from "@/components/agent/format";
import { compactPesoLabel } from "@/components/import/format";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { faint } from "./target-reading";

/** a titled card holding one mix: its own heading over the bar and the rows that read it */
export function MixSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<section aria-labelledby={titleId} className="flex flex-col gap-2">
			<h2 className="font-display text-h4" id={titleId}>
				{title}
			</h2>
			<div className="rounded-md bg-card p-4 shadow-(--ring-default) lg:px-5.5 lg:pt-5 lg:pb-6">
				{children}
			</div>
		</section>
	);
}

/** where the period's issued api came from, by the plans it was sold on */
export function ByPlan({
	byPlan,
	total,
}: {
	byPlan: SalesByPlan;
	/** the period's whole issued api, which every plan is a share of */
	total: number;
}) {
	const plans = planParts(byPlan);

	return (
		<MixSection title="By plan">
			{total === 0 ? (
				<p className="text-note text-muted-foreground">
					No issued sales in this period.
				</p>
			) : (
				<MixGroup bar={<StackedBar parts={plans} />} label="By plan">
					{plans.map((plan) => (
						<MixRow key={plan.key} part={plan} total={total} />
					))}
				</MixGroup>
			)}
		</MixSection>
	);
}

/** one slice of a whole: a row names it, a stacked bar draws it */
export interface MixPart {
	key: string;
	label: string;
	api: number;
	fill: Fill;
}

/** the four named plans and what fell below them (spec/metrics.md §1, Product mix) */
const planParts = ({ plans, rest }: SalesByPlan): MixPart[] => [
	...plans.map((plan, rank) => ({
		key: plan.napCode,
		label: plan.label,
		api: plan.api,
		fill: planFills[rank] ?? restFill,
	})),
	...(rest === null
		? []
		: [{ key: "rest", label: "Everything else", api: rest, fill: restFill }]),
];

/** the bar a mix draws, and a list of the rows that read it */
export function MixGroup({
	label,
	bar,
	children,
}: {
	/** the list's name for a screen reader; the section's heading says it to the eye */
	label: string;
	bar: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-2 lg:gap-2.5">
			{bar}
			<ul aria-label={label} className="flex flex-col gap-2">
				{children}
			</ul>
		</div>
	);
}

/**
 * the reading the stacked bar only draws. a count of agents drops its noun on the phone and keeps it
 * for a screen reader
 */
export function MixRow({
	part,
	total,
	count,
}: {
	part: MixPart;
	total: number;
	count?: number;
}) {
	return (
		<li className="flex items-center gap-2 text-note font-medium">
			<span
				aria-hidden="true"
				className={cn("size-2.5 shrink-0 rounded-xs", part.fill.swatch)}
			/>
			<span className="flex min-w-0 flex-1 items-baseline gap-2">
				<span className="truncate">{part.label}</span>
				{count === undefined ? null : (
					<>
						{" "}
						<span className="shrink-0 font-regular text-muted-foreground tabular-nums">
							{count}
							<span className="max-lg:sr-only">
								{count === 1 ? " agent" : " agents"}
							</span>
						</span>
					</>
				)}
			</span>
			<span className="font-semibold tabular-nums">
				{compactPesoLabel(part.api)}
			</span>
			<ShareLabel part={part.api} total={total} />
		</li>
	);
}

/**
 * parts of one whole as progress bars stacked at their running totals, the first on top and the last
 * run the whole way; an inline width would sit outside the design gate. a card-coloured right edge on
 * each but the last opens the gap between parts. nothing over nothing, or no parts, leaves the bare track.
 * a part a reversal netted below nothing draws as nothing, so the whole drawn is the parts above it
 */
export function StackedBar({ parts }: { parts: MixPart[] }) {
	const drawn = parts.map(({ api }) => Math.max(0, api));
	const whole = drawn.reduce((sum, api) => sum + api, 0);
	const layers = parts.map((part, index) => ({
		key: part.key,
		bar: part.fill.bar,
		value: barValue(
			drawn.slice(0, index + 1).reduce((sum, api) => sum + api, 0),
			whole,
		),
	}));
	const [base, ...over] = layers.reverse();

	return (
		<div
			aria-hidden="true"
			className="relative overflow-hidden rounded-(--radius-4)"
		>
			<Progress
				className={cn("h-2.5 rounded-none lg:h-3", base?.bar)}
				value={base?.value ?? 0}
			/>
			{over.map((layer) => (
				<Progress
					className={cn(
						"absolute inset-0 h-auto rounded-none bg-transparent",
						layer.bar,
						stackGap,
					)}
					key={layer.key}
					value={layer.value}
				/>
			))}
		</div>
	);
}

/** a figure over the whole beside it: a share rounding to nothing fades rather than reading as one */
function ShareLabel({ part, total }: { part: number; total: number }) {
	const share = shareOf(part, total);
	return (
		<span
			className={cn(
				"w-8 shrink-0 text-right text-caption font-regular tabular-nums",
				share.faint ? faint : "text-muted-foreground",
			)}
		>
			{share.label}
		</span>
	);
}

/** a part's colour twice over: the swatch beside its row, and its span of the stacked bar */
export interface Fill {
	swatch: string;
	bar: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const planFills: Fill[] = [
	{
		swatch: cn("bg-(--slate-900)"),
		bar: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-900)"),
	},
	{
		swatch: cn("bg-(--slate-700)"),
		bar: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-700)"),
	},
	{
		swatch: cn("bg-(--slate-500)"),
		bar: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-500)"),
	},
	{
		swatch: cn("bg-(--slate-400)"),
		bar: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-400)"),
	},
];
export const rookieFill = planFills[0] as Fill;
export const restFill: Fill = {
	swatch: cn("bg-(--slate-300)"),
	bar: cn("[&>[data-slot=progress-indicator]]:bg-(--slate-300)"),
};
const stackGap = cn(
	"[&>[data-slot=progress-indicator]]:border-card [&>[data-slot=progress-indicator]]:border-r-2",
);

/** how far the bar runs, which is a length rather than a reading: nothing over nothing draws empty */
const barValue = (part: number, total: number) =>
	total === 0 ? 0 : Math.min(100, Math.max(0, (part / total) * 100));
