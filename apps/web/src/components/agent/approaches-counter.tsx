import { PlusIcon, Undo2Icon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import {
	APPROACH_KINDS,
	APPROACH_PURPOSES,
	type ApproachDeltas,
	type ApproachKind,
	type ApproachTally,
} from "@/activity/funnels";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import type { ApproachPurpose } from "@/db/schema";
import { cn } from "@/lib/utils";
import { useHoldRepeat } from "./use-hold-repeat";
import { useTapLedger } from "./use-tap-ledger";

/** the day shut under the screen: the taps it refused are gone and no later one will land */
const DAY_CLOSED =
	"Midnight passed and the day closed. These taps weren't counted.";
/** anything else that stopped the write: the taps stand, and the next one carries them again */
const NOT_SAVED = "That didn't save. Your next tap sends it again.";

/** what the three purpose presses say; the plain approach is the press above them */
const TAG_PRESS: Record<ApproachPurpose, string> = {
	sell: "Sell",
	hire: "Hire",
	invite: "Invite",
};

export interface ApproachesCounterProps {
	/** the day Home counts against, and the approaches already on it under each kind */
	today: ApproachDay;
	/** what a burst of taps is written with */
	onAdjust(deltas: ApproachDeltas): Promise<void>;
	className?: string;
}

/**
 * today's approaches: one tally, a press per kind, and an Undo that takes back the last of them.
 * the press is the whole record — the purpose narrows a later report and is worth no points
 * (plan/activity-record/decisions.md §approach purposes)
 */
export function ApproachesCounter({
	today,
	onAdjust,
	className,
}: ApproachesCounterProps) {
	const { counts, failure, tap } = useTapLedger(today, onAdjust);
	const titleId = useId();
	const failureId = useId();
	const locked = failure?.reason === "closed";
	// a locked press points at the message saying why; a live one describes itself
	const describedBy = locked ? failureId : undefined;
	const total = APPROACH_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
	const phrase = split(counts);
	// the taps this screen made, newest last; read at the tick rather than at the last render, so
	// a hold on Undo takes them back one by one
	const taken = useRef<ApproachKind[]>([]);
	const [undoable, setUndoable] = useState(false);
	// a press that moved the count is over; a refused one has no new total to report
	const moved = useRef(false);
	const [settled, setSettled] = useState(0);
	const [said, setSaid] = useState({ seq: 0, text: "" });
	// read once, on the render the settle lands in: the hold's later ticks say nothing
	if (settled !== said.seq) {
		setSaid({ seq: settled, text: `Approaches ${total}` });
	}

	const settle = () => {
		if (moved.current) setSettled((seq) => seq + 1);
		moved.current = false;
	};
	const add = (kind: ApproachKind) => {
		if (locked) return;
		taken.current = [...taken.current, kind];
		setUndoable(true);
		moved.current = true;
		tap(kind, 1);
	};
	const undo = () => {
		const last = taken.current.at(-1);
		if (locked || last === undefined) return;
		taken.current = taken.current.slice(0, -1);
		setUndoable(taken.current.length > 0);
		moved.current = true;
		tap(last, -1);
	};

	return (
		<section
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-3.5 rounded-lg bg-card p-4", className)}
		>
			{/* the status regions sit in block flow, where an empty one takes no room and no gap */}
			<div>
				<div className="flex items-end justify-between gap-3">
					<span className="flex flex-col gap-0.5">
						<h2 className="font-display text-brand-lg" id={titleId}>
							Approaches
						</h2>
						<span className="text-note text-muted-foreground">
							anyone you talked to
						</span>
					</span>
					<span className="font-display text-h1 font-bold tabular-nums">
						{total}
					</span>
				</div>
				{/* every status region stays mounted while empty: one that arrives holding its text is read by nobody */}
				<div aria-live="polite" role="status">
					{failure === null ? null : (
						<div className="pt-3" key={failure.seq}>
							<FieldMessage id={failureId}>
								{failure.reason === "closed" ? DAY_CLOSED : NOT_SAVED}
							</FieldMessage>
						</div>
					)}
				</div>
				<div aria-live="polite" className="sr-only" role="status">
					{/* keyed like the failure above: two settles on one total are two nodes, so the second is read */}
					<span key={said.seq}>{said.text}</span>
				</div>
			</div>
			<Press
				className="h-16 w-full gap-2.5 rounded-lg"
				describedBy={describedBy}
				disabled={locked}
				settle={settle}
				step={() => add("plain")}
			>
				<PlusIcon data-icon="inline-start" />
				<span className="text-button-lg font-semibold">Approach</span>
			</Press>
			<div className="grid grid-cols-3 gap-2">
				{APPROACH_PURPOSES.map((kind) => (
					<Press
						className="h-12 w-full rounded-lg border-input"
						describedBy={describedBy}
						disabled={locked}
						key={kind}
						settle={settle}
						step={() => add(kind)}
						variant="outline"
					>
						<PlusIcon aria-hidden="true" className="size-3.5" />
						{TAG_PRESS[kind]}
					</Press>
				))}
			</div>
			<div className="-mt-1.5 flex items-center gap-3">
				{phrase === "" ? null : (
					<span className="text-caption font-regular text-muted-foreground">
						{phrase}
					</span>
				)}
				{/* 44px to the finger, the icon and word to the eye: the padding is the hit area */}
				<Press
					className="-mr-2 ml-auto h-11 min-w-11 gap-1.5 rounded-pill px-2.5 text-foreground"
					describedBy={describedBy}
					disabled={locked || !undoable}
					settle={settle}
					step={undo}
					variant="ghost"
				>
					<Undo2Icon
						aria-hidden="true"
						className="size-3.5 shrink-0 text-muted-foreground"
					/>
					<span className="text-note font-medium">Undo</span>
				</Press>
			</div>
		</section>
	);
}

/**
 * the day under each kind that counted one, as a phrase: `7 plain, 3 sell`. the kinds are named
 * for what they are, so nothing translates them
 */
function split(counts: ApproachTally): string {
	return APPROACH_KINDS.filter((kind) => counts[kind] > 0)
		.map((kind) => `${counts[kind]} ${kind}`)
		.join(", ");
}

interface PressProps {
	step(): void;
	/** a press that moved the count is over: a tap, a keyboard press, or a hold at its release */
	settle(): void;
	/** the press is dead but stays focusable, so what it says is still read where it stands */
	disabled: boolean;
	/** the message saying why, for a press to point at while the day is locked */
	describedBy: string | undefined;
	variant?: "default" | "outline" | "ghost";
	className: string;
	children: ReactNode;
}

/** one press of the counter: it counts on a tap and repeats while it is held */
function Press({
	step,
	settle,
	disabled,
	describedBy,
	variant,
	className,
	children,
}: PressProps) {
	const hold = useHoldRepeat(step, settle, disabled);

	return (
		<Button
			aria-describedby={describedBy}
			aria-disabled={disabled}
			className={cn(
				"touch-pan-y aria-disabled:opacity-(--overlay-disabled)",
				className,
			)}
			type="button"
			variant={variant}
			{...hold}
		>
			{children}
		</Button>
	);
}
