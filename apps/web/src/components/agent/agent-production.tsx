import type { ReactNode } from "react";
import type { AgentSales } from "@/carrier/agent-sales.server";
import type { PerformanceScope } from "@/carrier/performance.server";
import type { Promotion } from "@/carrier/promotion.server";
import { FilteredControl } from "@/components/um/filtered-control";
import { ProductionChart } from "@/components/um/production-chart";
import {
	type PeriodChoice,
	PeriodSwitch,
} from "@/components/um/segmented-switch";
import { ByPlan } from "@/components/um/where-it-came-from";
import { manilaDate } from "@/lib/manila-day";
import { monthOf } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { Leaderboard } from "@/rank/leaderboard.server";
import type { WhereYouRank } from "@/rank/where-you-rank.server";
import { longDayLabel } from "./format";
import { Production } from "./production";
import { PromotionRail } from "./promotion-cards";
import { PRU_DECIDES } from "./promotion-gates";
import { TeamBoard } from "./team-board";

export interface AgentProductionProps {
	/** which period every figure covers but the promotion gates and the crown beside the rank */
	scope: PerformanceScope;
	onPeriodChange: (choice: PeriodChoice) => void;
	/** the agent's own sales over the period; null on a seat carrying no agent code */
	sales: AgentSales | null;
	/**
	 * the four gates over the trailing twelve months; null on a seat with no agent code, which pru
	 * promotes nothing of
	 */
	promotion: Promotion | null;
	/** this agent's own place over the period and the crown they hold; null on a seat with no agent code */
	rank: WhereYouRank | null;
	/** the board, already ranked and in draw order: nothing is re-sorted or re-placed here */
	leaderboard: Leaderboard;
	/** the unit's name, which heads the board */
	unitName: string;
	/** the agent heads a subteam, so Subteam production opens My team */
	leadsTeam: boolean;
	/** the um's agent filter, drawn in the period switch's row; the agent's own screen has none */
	filter?: ReactNode;
	className?: string;
}

/** the agent's own production over the period the switch picked, and the unit's board (spec/product.md §3, Production) */
export function AgentProduction({
	scope,
	onPeriodChange,
	sales,
	promotion,
	rank,
	leaderboard,
	unitName,
	leadsTeam,
	filter,
	className,
}: AgentProductionProps) {
	const asOf = sales?.asOf ?? leaderboard.asOf;
	const custom = scope === "custom";
	const sharedPlace =
		leaderboard.production.find((row) => row.isViewer)?.sharedPlace ?? false;

	return (
		<div className={cn("flex flex-col gap-4 lg:gap-6", className)}>
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Production</h1>

			<div className="flex flex-col gap-3">
				{/* at 375 the as-of wraps under the switch rather than truncating */}
				<div className="flex flex-wrap items-center justify-between gap-2">
					<FilteredControl className="gap-2" filter={filter}>
						<PeriodSwitch
							bounds={leaderboard.bounds}
							onPeriodChange={onPeriodChange}
							period={leaderboard.period}
							scope={scope}
						/>
					</FilteredControl>
					{asOf === null ? null : (
						<p className="whitespace-nowrap text-subtle text-muted-foreground">
							As of {longDayLabel(asOf)}.
						</p>
					)}
				</div>
				<section
					aria-label={custom ? "Issued sales" : "Against target"}
					className="grid gap-3 lg:grid-cols-4 lg:gap-0 lg:overflow-clip lg:rounded-md lg:bg-card lg:frame"
				>
					<Production
						className={cn(
							"p-4 max-lg:rounded-md max-lg:bg-card max-lg:shadow-(--ring-default) lg:px-8 lg:py-6",
							promotion === null ? "lg:col-span-full" : "lg:col-span-3",
						)}
						rank={rank}
						sales={sales}
						scope={scope}
						sharedPlace={sharedPlace}
					/>
					{promotion === null ? null : (
						<PromotionRail
							className="p-4 max-lg:rounded-md max-lg:bg-card max-lg:shadow-(--ring-default) lg:border-border lg:border-l lg:bg-(--surface-muted) lg:px-5 lg:py-4.5"
							leadsTeam={leadsTeam}
							promotion={promotion}
						/>
					)}
				</section>
				{promotion === null ? null : (
					<p className="text-caption font-regular text-muted-foreground">
						{PRU_DECIDES}
					</p>
				)}
			</div>

			{/* minmax(0) at base too: an auto column grows to the rows' unwrapped width and scrolls 375 sideways */}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5">
				<TeamBoard
					leaderboard={leaderboard}
					scope={scope}
					unitName={unitName}
				/>
				{sales === null ? null : (
					<ByPlan byPlan={sales.byPlan} total={sales.api} />
				)}
			</div>

			{sales === null ? null : (
				<ProductionChart
					chart={sales.chart}
					currentMonth={monthOf(sales.period.end)}
					currentYear={manilaDate().slice(0, 4)}
					range={custom ? sales.period : null}
					targetMonthly={sales.perAgentMonthly}
					title="Your issued sales by month"
				/>
			)}
		</div>
	);
}
