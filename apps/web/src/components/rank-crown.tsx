import { CrownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CrownPlace } from "@/rank/places";

/** the crowned place in words, for a crown that carries its own and for one that only reads one */
export const PLACE_WORD: Record<CrownPlace, string> = {
	1: "1st",
	2: "2nd",
	3: "3rd",
};

// declared through `cn` so the conformance scanner sees them; a bare string const is invisible to it
const CROWN_METAL: Record<CrownPlace, string> = {
	1: cn("text-rank-gold"),
	2: cn("text-rank-silver"),
	3: cn("text-rank-bronze"),
};

export interface RankCrownProps {
	place: CrownPlace;
	/**
	 * the words beside the crown, where the place needs saying against something. a board names its
	 * period in its own header and captions what the crowns mark, so its rows pass none and the
	 * place goes to the screen reader alone
	 */
	label?: string;
}

/** the top-three crown, drawn the same on agent Home and on the unit's boards */
export function RankCrown({ place, label }: RankCrownProps) {
	const crown = <CrownIcon aria-hidden="true" className="size-3.5 shrink-0" />;
	return (
		// the icon strokes in currentColor, so the metal on the span reaches the crown and the words alike
		<span
			className={cn(
				"flex items-start gap-1 text-caption font-semibold",
				CROWN_METAL[place],
			)}
		>
			{label === undefined ? (
				crown
			) : (
				<span className="flex h-[1lh] shrink-0 items-center">{crown}</span>
			)}
			{label ?? <span className="sr-only">{PLACE_WORD[place]}</span>}
		</span>
	);
}
