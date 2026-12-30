import type { ReactNode } from "react";
import type { PerformanceScope } from "@/carrier/performance.server";
import { longDayLabel, shortDayLabel } from "@/components/agent/format";
import { rangeLabel } from "@/components/challenge/format";
import type { SalesTab } from "@/home/activities.server";
import type { DateSpan } from "@/home/unit-activity.server";
import { cn } from "@/lib/utils";
import { ClientMixCards } from "./client-mix";
import { FilteredControl } from "./filtered-control";
import { FunnelSection, SalesFunnelSteps } from "./funnel-card";
import { HomeAgentTable } from "./home-agent-table";
import { type PeriodChoice, PeriodSwitch } from "./segmented-switch";

export interface SalesActivityScreenProps {
	sales: SalesTab;
	/** the agent the filter narrowed the page to, their row marked in the table */
	markedAgentCode?: string;
	/** the name the funnel caption gives that agent, in place of *all agents* */
	agentName?: string;
	/** the period switch's reading and its change; none leaves the switch to whoever mounts the screen */
	period?: {
		scope: PerformanceScope;
		onPeriodChange: (choice: PeriodChoice) => void;
	};
	/** the agent filter, drawn in the period switch's row */
	filter?: ReactNode;
	className?: string;
}

/**
 * the Sales page: the sales funnel over the picked span, the agents ranked over it, then what
 * the clients came in as. every reading is written off `readSalesTab`'s figures
 */
export function SalesActivityScreen({
	sales,
	markedAgentCode,
	agentName,
	period,
	filter,
	className,
}: SalesActivityScreenProps) {
	return (
		<div className={cn("flex flex-col gap-5", className)}>
			{period === undefined && filter == null ? null : (
				<div className="flex flex-wrap items-center justify-end gap-2">
					<FilteredControl className="justify-end gap-2" filter={filter}>
						{period === undefined ? null : (
							<PeriodSwitch
								bounds={sales.bounds}
								onPeriodChange={period.onPeriodChange}
								period={sales.activity.span}
								scope={period.scope}
							/>
						)}
					</FilteredControl>
				</div>
			)}
			<FunnelSection
				caption={
					<span className="inline-flex flex-wrap items-baseline justify-end gap-x-2.5">
						<span>{spanLabel(sales.activity.span)}</span>{" "}
						<span>{agentName ?? "all agents"}</span>
					</span>
				}
				hideTitle
				title="Sales funnel"
			>
				<SalesFunnelSteps steps={sales.funnel} />
			</FunnelSection>

			<HomeAgentTable
				activity={sales.activity}
				markedAgentCode={markedAgentCode}
			/>

			<ClientMixCards clients={sales.clients} />
			{/* the note closes the cards above it, so it sits nearer them than the next section */}
			<p className="-mt-2 text-subtle text-muted-foreground">
				Worked out from every activity the agents logged. You see the figures,
				never a client’s alias.
			</p>
		</div>
	);
}

/** the span the page was read over as the funnel captions it: `3 Nov 2025 – 22 Sep`, the year only where it differs */
function spanLabel({ start, end }: DateSpan): string {
	return start.slice(0, 4) === end.slice(0, 4)
		? rangeLabel(start, end)
		: `${longDayLabel(start)} – ${shortDayLabel(end)}`;
}
