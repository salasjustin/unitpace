import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";
import { useId } from "react";
import type { Promotion } from "@/carrier/promotion.server";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
	type GateReading,
	MET_FILL,
	promotionGates,
	windowLabel,
} from "./promotion-gates";

export interface PromotionCardsProps {
	/** this agent's four gates over the trailing twelve months, as `readPromotion` returns them */
	promotion: Promotion;
	className?: string;
}

/**
 * the four gates, a card each. like every promotion reading it states no eligibility; the line
 * saying whose decision they inform is the screen's to set, and the um's agent detail sets none
 * (spec/product.md §9)
 */
export function PromotionCards({ promotion, className }: PromotionCardsProps) {
	return (
		<section className={cn("flex flex-col gap-2", className)}>
			<div className="flex items-baseline justify-between gap-2">
				<h2 className="font-display text-h4">Promotion</h2>
				<p className="flex flex-wrap items-baseline gap-x-2.5 text-subtle text-muted-foreground">
					<span>{windowLabel(promotion)}</span>{" "}
					<span>{promotion.met} of 4 met</span>
				</p>
			</div>
			<div className="grid grid-cols-1 gap-2.5 @md/production:grid-cols-2 @md/production:gap-3 @5xl/production:grid-cols-4">
				{promotionGates(promotion).map((gate) => (
					<GateCard key={gate.id} {...gate} />
				))}
			</div>
		</section>
	);
}

// through cn so the conformance gate sees the name; a bare string const is invisible to it
export const metPill = cn(
	"whitespace-nowrap rounded-pill bg-muted px-2 py-0.5 text-caption font-semibold text-met",
);

function GateCard({
	label,
	measure,
	gate,
	met,
	share,
	note,
	unread,
}: GateReading) {
	return (
		<div className="flex flex-col gap-3 rounded-lg bg-card p-4.5 shadow-(--ring-default)">
			<div className="flex items-center justify-between gap-2">
				<span className="text-row-title">{label}</span>
				{/* with no gate printed, the only visible words saying it is met; unmet is the bar's alone */}
				{met ? <span className={metPill}>Met</span> : null}
			</div>
			<span
				className={cn(
					unread
						? "text-large text-muted-foreground"
						: "font-display text-h2 font-bold tabular-nums",
					met && "text-met",
				)}
			>
				{measure}
				{/* the eye reads the gate and an unmet state off the bar, which a screen reader skips */}
				<span className="sr-only">
					{unread ? `, against ${gate}` : ` of ${gate}`}
					{met ? null : ", not met"}
				</span>
			</span>
			{/* the figures above carry the reading; the bar is the same fact drawn */}
			<Progress
				aria-hidden="true"
				className={cn("h-2 rounded-(--radius-track)", met && MET_FILL)}
				value={share}
			/>
			{note === undefined ? null : (
				<p className="text-note text-muted-foreground">{note}</p>
			)}
		</div>
	);
}

export interface PromotionRailProps {
	/** this agent's four gates over the trailing twelve months, as `readPromotion` returns them */
	promotion: Promotion;
	/** the agent heads a subteam, whose production opens on My team */
	leadsTeam: boolean;
	className?: string;
}

/**
 * the four gates as a quiet rail beside Production's headline: a compact row each, two across on the
 * phone. the line saying whose decision they inform is the screen's to set under the card
 */
export function PromotionRail({
	promotion,
	leadsTeam,
	className,
}: PromotionRailProps) {
	const titleId = useId();
	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-3.5 lg:gap-2.5", className)}
		>
			<div className="flex items-baseline justify-between gap-2 lg:flex-col lg:items-start lg:justify-start lg:gap-0.5">
				<h2 className="text-ui font-semibold" id={titleId}>
					Promotion
				</h2>
				<p className="text-caption font-regular text-muted-foreground">
					{windowLabel(promotion)}
				</p>
			</div>
			<ul className="grid grid-cols-2 gap-4 lg:flex lg:flex-col lg:gap-2 lg:border-border lg:border-t lg:pt-2.5">
				{promotionGates(promotion).map((gate) => (
					<GateRow gate={gate} key={gate.id} leadsTeam={leadsTeam} />
				))}
			</ul>
		</section>
	);
}

const gateLabel = cn("text-caption text-muted-foreground lg:mr-auto");

function GateRow({
	gate: { id, label, measure, gate, met, share, note, unread },
	leadsTeam,
}: {
	gate: GateReading;
	leadsTeam: boolean;
}) {
	return (
		<li className="flex flex-col gap-1">
			<div className="flex flex-col lg:flex-row lg:items-baseline lg:gap-2">
				{id === "subteam" && leadsTeam ? (
					// the padding lifts the hit area to the 24px floor; the margin hands the row its line back
					<Link
						className={cn(
							gateLabel,
							"-my-1 inline-flex items-center gap-1 self-start py-1 no-underline hover:underline focus-visible:outline-2 focus-visible:outline-(--focus-ring)",
						)}
						to="/agent/my-team"
					>
						{label}
						<ArrowUpRightIcon aria-hidden="true" className="size-3" />
					</Link>
				) : (
					<span className={gateLabel}>{label}</span>
				)}
				<span className="flex flex-wrap items-baseline gap-2">
					<span
						className={cn(
							unread
								? "text-ui text-muted-foreground max-lg:py-1"
								: "font-display text-large tabular-nums lg:font-sans lg:text-ui lg:font-semibold",
							met && "text-met",
						)}
					>
						{measure}
						{/* the eye reads the gate and an unmet state off the bar, which a screen reader skips */}
						<span className="sr-only">
							{unread ? `, against ${gate}` : ` of ${gate}`}
							{met ? null : ", not met"}
						</span>
					</span>
					{met ? <span className={metPill}>Met</span> : null}
				</span>
			</div>
			<Progress
				aria-hidden="true"
				className={cn("h-1.5 rounded-(--radius-track)", met && MET_FILL)}
				value={share}
			/>
			{/* the agent's own screen cuts the downline note; agent detail keeps it */}
			{note === undefined || id === "subteam" ? null : (
				<p className="text-caption font-regular text-muted-foreground">
					{note}
				</p>
			)}
		</li>
	);
}
