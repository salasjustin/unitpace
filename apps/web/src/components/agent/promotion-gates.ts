import type { Promotion } from "@/carrier/promotion.server";
import { monthYearLabel, wholePesoLabel } from "@/components/import/format";
import { cn } from "@/lib/utils";
import { monthLabel } from "./format";

/** which of pru's four gates a reading is */
export type GateKey = "subteam" | "personal" | "active" | "persistency";

/** one gate as every promotion reading draws it */
export interface GateReading {
	id: GateKey;
	label: string;
	/** what the window measured, already formatted in this gate's own unit */
	measure: string;
	/** what it is read against, in the same unit */
	gate: string;
	met: boolean;
	/** how much of the track the fill runs over, 0–100 */
	share: number;
	/** the line under the bar, where this gate has one */
	note?: string;
	/** the measure is a state rather than a figure, and reads as one */
	unread?: boolean;
}

/** persistency comes off pru's statement, and says so wherever it shows (metrics §2) */
const FROM_PRU = "From Pru";

/** the four gates pru reads a promotion against, in the order every reading lists them */
export function promotionGates({
	subteamProduction,
	personalProduction,
	activeAgents,
	persistency,
}: Promotion): GateReading[] {
	return [
		// the note names no person: the same reading is seen by the agent on home and by the um on
		// agent detail, where "you" would name the wrong one
		{
			id: "subteam",
			label: "Subteam production",
			measure: wholePesoLabel(subteamProduction.value),
			gate: wholePesoLabel(subteamProduction.gate),
			met: subteamProduction.met,
			share: gateShare(subteamProduction.value, subteamProduction.gate),
			note: "Own plus full downline",
		},
		{
			id: "personal",
			label: "Personal production",
			measure: wholePesoLabel(personalProduction.value),
			gate: wholePesoLabel(personalProduction.gate),
			met: personalProduction.met,
			share: gateShare(personalProduction.value, personalProduction.gate),
		},
		{
			id: "active",
			label: "Avg monthly active agents",
			measure: mean.format(activeAgents.value),
			gate: mean.format(activeAgents.gate),
			met: activeAgents.met,
			share: gateShare(activeAgents.value, activeAgents.gate),
		},
		/**
		 * the fourth, which is the only one with nothing to read. an agent pru has said nothing
		 * about is *not entered* — neither nought percent nor the month before — and an unknown is
		 * not a pass
		 */
		{
			id: "persistency",
			label: "Personal persistency",
			measure:
				persistency.rate === null
					? "Not entered"
					: `${Math.round(persistency.rate)}%`,
			gate: `${persistency.gate}%`,
			met: persistency.met,
			share:
				persistency.rate === null
					? 0
					: gateShare(persistency.rate, persistency.gate),
			// the month the rate was typed for, which moves with it: a rate entered three months
			// ago reads identically to last week's otherwise
			note:
				persistency.month === null
					? FROM_PRU
					: `${FROM_PRU} · ${monthYearLabel(persistency.month)}`,
			unread: persistency.rate === null,
		},
	];
}

/**
 * how far the fill runs, which is a length and not a reading: a measure past its gate fills the
 * track and stops there, and a reversal deep enough to turn a window negative draws empty
 */
const gateShare = (value: number, gate: number) =>
	Math.min(100, Math.max(0, (value / gate) * 100));

/** the active-agent mean and its gate in one format, so `2.75` is read against `3`, not `3.00` */
const mean = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/**
 * the months the gates really ran over. imports that reach no further back than the window's own
 * start leave every gate partial, and the reading says which month it runs from instead
 * (spec/import.md §First run, spec/metrics.md §1)
 */
export function windowLabel({ window, coveredFrom }: Promotion): string {
	const from = window.start.slice(0, 7);
	return coveredFrom !== null && coveredFrom > from
		? `Since ${monthLabel(coveredFrom)}`
		: "Last 12 months";
}

/** the footer every promotion reading carries */
export const PRU_DECIDES =
	"Promotion is Pru's decision. These four are information only.";

// through cn so the conformance gate sees the name; a bare string const is invisible to it
export const MET_FILL = cn("[&>[data-slot=progress-indicator]]:bg-met");
