import { type ReactNode, useId } from "react";
import { formatPoints, shareOf } from "@/components/agent/format";
import type {
	LoggedFunnel,
	SalesFunnelStep,
	SalesStep,
} from "@/home/sales-funnel";
import { cn } from "@/lib/utils";
import { SALES_STEP_LABEL } from "./sales-steps";

// a funnel's steps, each shaded a step darker than the one it came from. the ink belongs to its
// fill: the pale shades carry slate ink and the deep ones white, and neither travels.
// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const palest = {
	box: cn("bg-(--slate-100)"),
	label: cn("text-(--slate-600)"),
	value: cn("text-(--slate-900)"),
	note: cn("text-(--slate-600)"),
	mark: cn("text-(--slate-900)"),
};

const paler = {
	box: cn("bg-(--slate-300)"),
	label: cn("text-(--slate-600)"),
	value: cn("text-(--slate-900)"),
	note: cn("text-(--slate-600)"),
	mark: cn("text-(--slate-900)"),
};

const middling = {
	box: cn("bg-(--slate-500)"),
	label: cn("text-(--slate-200)"),
	value: cn("text-white"),
	note: cn("text-(--slate-200)"),
	mark: cn("text-white"),
};

const darker = {
	box: cn("bg-(--slate-700)"),
	label: cn("text-(--slate-300)"),
	value: cn("text-white"),
	note: cn("text-(--slate-300)"),
	mark: cn("text-white"),
};

const darkest = {
	box: cn("bg-(--slate-900)"),
	label: cn("text-(--slate-300)"),
	value: cn("text-white"),
	note: cn("text-(--slate-300)"),
	mark: cn("text-white"),
};

type StepSkin = typeof darkest;

const stepSkins = [palest, paler, darker, darkest];

// five cards take the shade between, so the ramp still ends where the four-step one does
const salesSkins = [palest, paler, middling, darker, darkest];

/**
 * one step's box, the same shape whichever funnel drew it. the words are the caller's: the two
 * funnels name their steps from different vocabularies and read their counts to different scales
 */
function StepBox({
	skin,
	label,
	count,
	children,
}: {
	skin: StepSkin;
	label: string;
	count: string;
	/** the line under the count */
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"flex min-w-0 flex-col gap-1 rounded-md px-4 py-3.5",
				skin.box,
			)}
		>
			<span className={cn("text-note font-medium", skin.label)}>{label}</span>
			<span
				className={cn(
					"font-display text-h2 font-bold tabular-nums",
					skin.value,
				)}
			>
				{count}
			</span>
			<span className={cn("min-h-4 text-caption font-regular", skin.note)}>
				{children}
			</span>
		</div>
	);
}

export interface FunnelSectionProps {
	title: string;
	/** keeps the title as the section's accessible name but draws only the caption, for a page whose tab already names it */
	hideTitle?: boolean;
	/** the scope the counts cover: span and agent scope as separate elements */
	caption: ReactNode;
	/** the steps, and whatever is drawn above or under them */
	children: ReactNode;
	className?: string;
}

/** a funnel's head and whatever steps the caller draws under it */
export function FunnelSection({
	title,
	hideTitle = false,
	caption,
	children,
	className,
}: FunnelSectionProps) {
	const titleId = useId();
	// straight on the page, no card box: the steps are boxes of their own
	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-4.5", className)}
		>
			<div className="flex items-baseline gap-3">
				<h2
					className={cn("mr-auto font-display text-h4", hideTitle && "sr-only")}
					id={titleId}
				>
					{title}
				</h2>
				<span className="text-right text-caption text-muted-foreground">
					{caption}
				</span>
			</div>
			{children}
		</section>
	);
}

/** the record's four logged steps and what each hop kept of the one above it */
export function LoggedFunnelSteps({ funnel }: { funnel: LoggedFunnel }) {
	return (
		// four across from 768 up; one per row on a phone, so each step reads down the page in funnel order
		<div className="grid grid-cols-1 gap-3 md:grid-cols-4">
			{funnel.steps.map((step, index) => {
				const above = funnel.steps[index - 1]?.step;
				const skin = stepSkins[index] ?? darkest;
				return (
					<StepBox
						count={String(step.count)}
						key={step.step}
						label={SALES_STEP_LABEL[step.step]}
						skin={skin}
					>
						<HopNote
							hop={
								step.conversionPercent === null || above === undefined
									? null
									: `${shareOf(step.conversionPercent, 100).label} of ${SALES_STEP_LABEL[above].toLowerCase()}`
							}
							lowest={step.step === funnel.weakestStep}
							skin={skin}
						/>
					</StepBox>
				);
			})}
		</div>
	);
}

/** a four-step card's line under its count: the hop's reading, and the mark on the weakest one */
function HopNote({
	hop,
	lowest,
	skin,
}: {
	/** null where the hop has no reading */
	hop: string | null;
	lowest: boolean;
	skin: StepSkin;
}) {
	return (
		<span className="inline-flex flex-wrap gap-x-2">
			{hop === null ? null : <span>{hop}</span>}
			{hop !== null && lowest ? " " : null}
			{lowest ? (
				<span className={cn("font-semibold", skin.mark)}>lowest step</span>
			) : null}
		</span>
	);
}

/**
 * approach through issue: five cards, each hop read against the step above it.
 *
 * no weakest-hop mark, unlike the logged four: issued trails a submission by the weeks the
 * carrier takes over it, so the mark would rest on the last card for good and read as a finding
 */
export function SalesFunnelSteps({ steps }: { steps: SalesFunnelStep[] }) {
	return (
		// all five across from 1024, where the row has the width for them; three from 768, and one
		// column on a phone, where five would leave the counts unreadable
		<div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
			{steps.map((step, index) => (
				<SalesFunnelCell
					index={index}
					key={step.step}
					step={step}
					stepAbove={steps[index - 1]?.step}
				/>
			))}
		</div>
	);
}

function SalesFunnelCell({
	step,
	stepAbove,
	index,
}: {
	step: SalesFunnelStep;
	/** the step this one converted from; the first step has none */
	stepAbove: SalesStep | undefined;
	index: number;
}) {
	return (
		<StepBox
			count={formatPoints(step.count)}
			label={SALES_STEP_LABEL[step.step]}
			skin={salesSkins[index] ?? darkest}
		>
			{salesNote(step, stepAbove)}
		</StepBox>
	);
}

/**
 * the line under a count. the first step converted from nothing — every approach is one bucket,
 * whether the agent was selling or hiring — and the last is the import's own figure
 */
function salesNote(
	step: SalesFunnelStep,
	stepAbove: SalesStep | undefined,
): string {
	if (stepAbove === undefined) return "one bucket: selling or hiring";
	// a hop with no reading has nothing to say, and nothing is not nought percent
	const hop =
		step.conversionPercent === null
			? null
			: `${shareOf(step.conversionPercent, 100).label} of ${SALES_STEP_LABEL[stepAbove].toLowerCase()}`;
	if (step.step !== "issued") return hop ?? "";
	return hop === null ? "from the import" : `${hop}, from the import`;
}
