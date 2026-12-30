import type { AgentSales } from "@/carrier/agent-sales.server";
import type { PerformanceScope } from "@/carrier/performance.server";
import { placeWords } from "@/components/challenge/format";
import { wholePesoLabel } from "@/components/import/format";
import { PLACE_WORD, RankCrown } from "@/components/rank-crown";
import { paceAgainst } from "@/components/um/pace";
import {
	faint,
	IssuedFigure,
	NoReading,
	StripFigure,
	TargetReading,
} from "@/components/um/target-reading";
import { cn } from "@/lib/utils";
import type { WhereYouRank } from "@/rank/where-you-rank.server";

export interface ProductionProps {
	scope: PerformanceScope;
	/** the agent's own sales over the period; null on a seat carrying no agent code */
	sales: AgentSales | null;
	/** the agent's place over the period and the crown they hold over twelve months */
	rank: WhereYouRank | null;
	/** the agent shares their place on the board with someone */
	sharedPlace: boolean;
	className?: string;
}

/** the agent's issued sales against their target over the period, or alone over a custom range, with cases, case size and rank under it */
export function Production({
	scope,
	sales,
	rank,
	sharedPlace,
	className,
}: ProductionProps) {
	return (
		<div className={cn("flex flex-col gap-3 lg:gap-4", className)}>
			<span className="text-caption text-muted-foreground">Issued sales</span>
			{sales === null ? (
				// a seat with no agent code has no carrier reading at all, which is not sales of zero
				<span className={cn("font-display text-h1", faint)}>
					<NoReading />
				</span>
			) : scope === "custom" ? (
				<IssuedFigure issued={sales.api} />
			) : (
				<TargetReading
					issued={sales.api}
					pace={paceAgainst({
						scope,
						periodEnd: sales.period.end,
						target: sales.target,
						issued: sales.api,
						asOf: sales.asOf,
					})}
					target={sales.target}
					whose="own"
				/>
			)}
			<dl className="grid grid-cols-3 border-border border-t pt-3 lg:pt-4">
				<StripFigure
					label="Cases"
					value={sales === null ? null : String(sales.cases)}
				/>
				<StripFigure
					label="Average case size"
					short="Avg case"
					value={sales?.averageCaseSize ?? null}
				/>
				<RankFigure rank={rank} shared={sharedPlace} />
			</dl>
		</div>
	);
}

/**
 * the agent's place over the period, the place they are chasing, and the crown they hold. the place
 * is the period's; the crown is the trailing twelve months and says so, or a 4th beside a gold crown
 * reads as a contradiction
 */
function RankFigure({
	rank,
	shared,
}: {
	rank: WhereYouRank | null;
	shared: boolean;
}) {
	const placed = rank?.production ?? null;
	const behind = behindLabel(placed);
	const crown = rank?.crown ?? null;
	return (
		<StripFigure
			aside={
				rank === null || placed === null ? undefined : (
					<>
						of {rank.fieldSize}
						<span className="max-sm:sr-only"> on issued sales</span>
					</>
				)
			}
			below={
				behind === null && crown === null ? undefined : (
					<span className="flex flex-col items-start gap-0.5">
						{behind === null ? null : (
							<span className="text-caption font-regular text-muted-foreground">
								{behind}
							</span>
						)}
						{crown === null ? null : (
							<RankCrown
								label={`${PLACE_WORD[crown]} over the last 12 months`}
								place={crown}
							/>
						)}
					</span>
				)
			}
			label="Rank"
			value={placed === null ? null : placeWords(placed.place, shared)}
		/>
	);
}

/**
 * the distance to the place above. first place has no place above and prints no distance at all.
 * the place named is the reading's own `behindPlace`, never `place` less one: ties share a place
 * and the next one skips, so the agent below two joint seconds chases 2nd and 3rd is held by nobody
 */
function behindLabel(production: WhereYouRank["production"]): string | null {
	if (production === null) return null;
	const { behind, behindPlace } = production;
	return behind === null || behindPlace === null
		? null
		: `${wholePesoLabel(behind)} behind ${placeWords(behindPlace, false)}`;
}
