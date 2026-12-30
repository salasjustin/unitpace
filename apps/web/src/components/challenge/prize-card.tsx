import { useId } from "react";
import { cn } from "@/lib/utils";
import { prizeLines } from "./format";

export interface PrizeCardProps {
	/** the um's own words for what the challenge pays */
	prize: string;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const tiers = cn(
	"grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:gap-x-8 md:gap-y-2",
);
const tierRow = cn("flex flex-col md:col-span-2 md:grid md:grid-cols-subgrid");

/**
 * what a challenge pays, under its own heading. tiers read as a two-column ledger, what earns each
 * on the left; a phone stacks each tier's reward under its condition
 */
export function PrizeCard({ prize, className }: PrizeCardProps) {
	const titleId = useId();
	const lines = prizeLines(prize);
	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			<h2 className="font-display text-h4" id={titleId}>
				Prize
			</h2>
			<div className="rounded-md bg-card p-5 shadow-(--ring-default)">
				{lines === null ? (
					<p className="text-ui font-regular whitespace-pre-line">{prize}</p>
				) : (
					<ul className={tiers}>
						{lines.map((line, index) =>
							line.kind === "tier" ? (
								<li className={tierRow} key={index}>
									<span className="text-ui font-regular text-muted-foreground">
										{line.condition}
									</span>
									<span className="text-ui font-medium">{line.reward}</span>
								</li>
							) : (
								<li className="text-ui font-regular md:col-span-2" key={index}>
									{line.text}
								</li>
							),
						)}
					</ul>
				)}
			</div>
		</section>
	);
}
