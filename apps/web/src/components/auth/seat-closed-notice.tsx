import { signInErrorSentence } from "@/auth/errors";
import { AuthCard } from "./auth-page";

/** replaces sign-in once auth answers SEAT_CLOSED: a notice only, nothing to act on */
export function SeatClosedNotice({
	unitName,
	className,
}: {
	unitName: string;
	className?: string;
}) {
	return (
		<AuthCard className={className}>
			<span className="self-start rounded-pill bg-secondary px-2.5 py-(--space-5) text-caption text-(--slate-600)">
				Seat closed
			</span>
			<div className="flex flex-col gap-1.5">
				<h1 className="font-display text-h3">You have left {unitName}</h1>
				<p className="text-subtle text-muted-foreground">
					{signInErrorSentence("SEAT_CLOSED")} The unit’s numbers are no longer
					yours to see.
				</p>
			</div>
			<p className="text-note text-muted-foreground">
				Policies you wrote stay in the unit’s figures for the months they were
				written.
			</p>
		</AuthCard>
	);
}
