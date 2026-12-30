import { PencilIcon } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import type { RecentSalesPage } from "@/carrier/issued-sales.server";
import type {
	ActiveAgents,
	Performance,
	PerformanceScope,
	Persistency,
	TenureSide,
} from "@/carrier/performance.server";
import { ACTIVE_AGENT_API } from "@/carrier/thresholds";
import { longDayLabel, monthLabel } from "@/components/agent/format";
import { wholePesoLabel } from "@/components/import/format";
import { manilaDate } from "@/lib/manila-day";
import { printedPercent } from "@/lib/percent";
import { cn } from "@/lib/utils";
import {
	EditTargetsDialog,
	type SalesTargetValues,
	type SaveTargetsOutcome,
} from "./edit-targets-dialog";
import { FilteredControl } from "./filtered-control";
import { paceAgainst } from "./pace";
import { ProductionByAgent } from "./production-by-agent";
import { chartFootnote, ProductionChart } from "./production-chart";
import { RecentSales } from "./recent-sales";
import { type PeriodChoice, PeriodSwitch } from "./segmented-switch";
import {
	faint,
	figureNote,
	IssuedFigure,
	NoReading,
	StripFigure,
	TargetReading,
} from "./target-reading";
import {
	ByPlan,
	MixGroup,
	type MixPart,
	MixRow,
	MixSection,
	restFill,
	rookieFill,
	StackedBar,
} from "./where-it-came-from";

export interface ProductionScreenProps {
	performance: Performance;
	/** which period the figures cover; the toggle reads it and reports a change back */
	scope: PerformanceScope;
	onPeriodChange: (choice: PeriodChoice) => void;
	onSaveTargets: (values: SalesTargetValues) => Promise<SaveTargetsOutcome>;
	/** the ledger's issued rows, newest first: every page read so far */
	recentSales: RecentSalesPage;
	onLoadMore: () => Promise<void>;
	/** the agent filter, drawn in the period switch's row */
	filter?: ReactNode;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const figureLabel = cn("text-caption text-muted-foreground");
// a card of its own on the phone, a plain column of the headline's panel from lg up
const panelFigure = cn(
	"flex flex-col gap-0.5 px-4 py-3.5 max-lg:rounded-md max-lg:bg-card max-lg:shadow-(--ring-default) lg:gap-1 lg:p-0",
);
const panelValue = cn(
	"font-display text-h3 font-bold tabular-nums lg:text-h2 lg:font-bold",
);

/** the unit's own production over the period the toggle picked (spec/product.md §5, Production) */
export function ProductionScreen({
	performance,
	scope,
	onPeriodChange,
	onSaveTargets,
	recentSales,
	onLoadMore,
	filter,
}: ProductionScreenProps) {
	const [editing, setEditing] = useState(false);
	const {
		period,
		total,
		target,
		activeAgents,
		averageApi,
		averageCaseSize,
		byPlan,
		rookies,
		everyoneElse,
		production,
		persistency,
		chart,
		asOf,
		bounds,
	} = performance;
	const month = period.end.slice(0, 7);
	const custom = scope === "custom";

	return (
		<div className="flex flex-col gap-6">
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Production</h1>

			<div className="flex flex-col gap-3">
				{/* at 375 the as-of wraps under the switch rather than truncating */}
				<div className="flex flex-wrap items-center justify-between gap-2">
					<FilteredControl className="gap-2" filter={filter}>
						<PeriodSwitch
							bounds={bounds}
							onPeriodChange={onPeriodChange}
							period={period}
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
					aria-label={custom ? "Issued sales total" : "Against target"}
					className="grid gap-3 lg:grid-cols-4 lg:gap-0 lg:overflow-clip lg:rounded-md lg:bg-card lg:frame"
				>
					<div className="flex flex-col gap-3.5 p-5 max-lg:rounded-md max-lg:bg-card max-lg:shadow-(--ring-default) lg:col-span-3 lg:gap-4.5 lg:px-8 lg:py-7">
						<div className="flex items-baseline gap-3">
							<span className={cn(figureLabel, "mr-auto")}>Issued sales</span>
							<EditTargetsDialog
								onOpenChange={setEditing}
								onSave={onSaveTargets}
								open={editing}
								targets={{
									teamMonthly: target.monthly,
									perAgentMonthly: target.perAgentMonthly,
								}}
								trigger={
									// the padding lifts the hit area to the 24px floor; the margin hands the row its line back
									<button
										className="-my-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm py-1 text-caption font-medium text-foreground outline-none hover:text-(--slate-600) focus-visible:shadow-(--ring-focus)"
										type="button"
									>
										<PencilIcon
											aria-hidden="true"
											className="size-3 shrink-0 text-muted-foreground"
										/>
										Edit targets
									</button>
								}
							/>
						</div>
						{custom ? (
							<IssuedFigure issued={total.api} />
						) : (
							<TargetReading
								issued={total.api}
								pace={paceAgainst({
									scope,
									periodEnd: period.end,
									target: target.total,
									issued: total.api,
									asOf,
								})}
								target={target.total}
							/>
						)}
						<dl className="grid grid-cols-3 border-border border-t pt-3.5 lg:pt-4.5">
							<StripFigure label="Cases" value={String(total.cases)} />
							<StripFigure
								label="Average case size"
								short="Avg case"
								value={averageCaseSize}
							/>
							<StripFigure
								label="Average API per active agent"
								short="Avg / agent"
								value={averageApi}
							/>
						</dl>
					</div>

					{/* the figures the toggle doesn't move: a twelve-month count and the month persistency was
					    entered for, like the january-to-december chart below (decisions.md, Period rule) */}
					<div className="grid grid-cols-2 gap-3 lg:flex lg:flex-col lg:gap-5.5 lg:border-border lg:border-l lg:bg-(--surface-muted) lg:p-7">
						<PersistencyFigure persistency={persistency} />
						<div
							className={cn(
								panelFigure,
								"lg:border-border lg:border-t lg:pt-5",
							)}
						>
							<span className={figureLabel}>Active agents</span>
							<span className={panelValue}>{activeAgents.count}</span>
							<span className={figureNote}>
								{activeWindowNote(activeAgents)}
							</span>
						</div>
					</div>
				</section>
			</div>

			{/* minmax(0) at base too: an auto column grows to the phone rows' unwrapped width and scrolls 375 sideways */}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
				<ProductionByAgent production={production} />
				<div className="flex flex-col gap-5">
					<ByPlan byPlan={byPlan} total={total.api} />
					<ByTenure everyoneElse={everyoneElse} rookies={rookies} />
				</div>
			</div>

			<ProductionChart
				chart={chart}
				currentMonth={month}
				currentYear={manilaDate().slice(0, 4)}
				// a custom range ends where it was picked, not on the as-of day the month runs to
				footnote={chartFootnote(chart, month, custom ? null : asOf)}
				range={custom ? period : null}
				targetMonthly={target.monthly}
				title="Issued sales by month"
			/>

			<RecentSales onLoadMore={onLoadMore} recentSales={recentSales} />
		</div>
	);
}

/**
 * the unit's rate off the admin's own monthly entry. no month typed into at all is *not entered*,
 * which is neither nought percent nor the month before (spec/metrics.md §2)
 */
function PersistencyFigure({
	persistency,
}: {
	persistency: Persistency | null;
}) {
	const source = "From Pru";
	if (persistency === null) {
		return (
			<div className={panelFigure}>
				<span className={figureLabel}>Persistency</span>
				<span className={cn(panelValue, faint)}>
					<NoReading />
				</span>
				<span className={cn(figureNote, "flex flex-wrap gap-x-2")}>
					<span>Not entered</span> <span>{source}</span>
				</span>
			</div>
		);
	}
	const notes = [source];
	if (persistency.notEntered > 0) {
		notes.unshift(`${agentCount(persistency.notEntered)} not entered`);
	}

	return (
		<div className={panelFigure}>
			<span className={figureLabel}>
				Persistency, {monthLabel(persistency.month)}
			</span>
			<span className={panelValue}>{printedPercent(persistency.rate)}%</span>
			<span className={cn(figureNote, "flex flex-wrap gap-x-2")}>
				{notes.map((note, index) => (
					<Fragment key={note}>
						{index > 0 ? " " : null}
						<span>{note}</span>
					</Fragment>
				))}
			</span>
		</div>
	);
}

/** who sold the period's api, by tenure */
function ByTenure({
	rookies,
	everyoneElse,
}: {
	rookies: TenureSide;
	everyoneElse: TenureSide;
}) {
	// the period's api from agents inside six months of appointment, against everybody else's
	const tenureTotal = rookies.api + everyoneElse.api;
	const rookiePart: MixPart = {
		key: "rookies",
		label: "Rookies",
		api: rookies.api,
		fill: rookieFill,
	};
	const everyonePart: MixPart = {
		key: "everyone-else",
		label: "Everyone else",
		api: everyoneElse.api,
		fill: restFill,
	};

	return (
		<MixSection title="By tenure">
			<MixGroup
				bar={<StackedBar parts={[rookiePart, everyonePart]} />}
				label="By tenure"
			>
				<MixRow count={rookies.agents} part={rookiePart} total={tenureTotal} />
				<MixRow
					count={everyoneElse.agents}
					part={everyonePart}
					total={tenureTotal}
				/>
			</MixGroup>
		</MixSection>
	);
}

/** `1 agent` / `9 agents`, so a unit of one never reads as `1 agents` */
const agentCount = (count: number) =>
	`${count} ${count === 1 ? "agent" : "agents"}`;

/**
 * what the twelve-month count covers. a pull reaching no further back than the window's own start
 * leaves the count partial, and the card says which month it really runs from (spec/metrics.md §1)
 */
function activeWindowNote({ window, coveredFrom }: ActiveAgents): string {
	const from = window.start.slice(0, 7);
	const since =
		coveredFrom !== null && coveredFrom > from
			? `since ${monthLabel(coveredFrom)}`
			: "last 12 months";
	return `${wholePesoLabel(ACTIVE_AGENT_API)}+ issued, ${since}`;
}
