import type { ClientWarmth } from "@/db/schema";
import { cn } from "@/lib/utils";

export const WARMTH_LABEL: Record<ClientWarmth, string> = {
	cold: "Cold",
	warm: "Warm",
};

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const chip = cn(
	"rounded-pill bg-secondary px-2 py-0.5 text-caption text-(--text-subtle)",
);

export interface ClientChipsProps {
	/** the word the agent gave the client's job, from the unit's list or their own typing */
	occupation: string | null;
	warmth: ClientWarmth | null;
	className?: string;
}

/**
 * what the agent knows about a client, beside their alias: both are theirs to skip, and a client
 * with neither draws nothing at all rather than an empty row
 */
export function ClientChips({
	occupation,
	warmth,
	className,
}: ClientChipsProps) {
	if (occupation === null && warmth === null) return null;
	return (
		<span className={cn("flex flex-wrap gap-1", className)}>
			{occupation === null ? null : <span className={chip}>{occupation}</span>}
			{warmth === null ? null : (
				<span className={chip}>{WARMTH_LABEL[warmth]}</span>
			)}
		</span>
	);
}
