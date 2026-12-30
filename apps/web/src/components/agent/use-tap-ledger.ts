import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type {
	ApproachDeltas,
	ApproachKind,
	ApproachTally,
} from "@/activity/funnels";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { isDayLocked } from "./day-locked";
import { createTapLedger, type TapLedger } from "./tap-ledger";

/** what stopped the last write; the counter reads no further into it than its two messages */
export interface Failure {
	reason: "closed" | "unsaved";
	/** new on every failed write, so a repeat of the same message is a new node and is read again */
	seq: number;
}

/** a failed write, told apart from the one before it even when the message is the same */
const failed =
	(reason: Failure["reason"]) =>
	(standing: Failure | null): Failure => ({
		reason,
		seq: (standing?.seq ?? 0) + 1,
	});

export interface TappedDay {
	/** what the screen shows: the day as read, plus every tap since */
	counts: ApproachTally;
	/** what stopped the last write; null while every write has landed */
	failure: Failure | null;
	tap(kind: ApproachKind, step: number): void;
}

/**
 * the day's approaches as the screen holds them between writes: a tap moves the count at once,
 * the ledger batches the burst, and `onAdjust` carries it out once the tapping stops. whatever
 * calls this re-renders on every tap, which is why the counter calls it and Home does not.
 */
export function useTapLedger(
	today: ApproachDay,
	onAdjust: (deltas: ApproachDeltas) => Promise<void>,
): TappedDay {
	const [failure, setFailure] = useState<Failure | null>(null);
	// the write as the tapping render holds it, not as the render that created the ledger did
	const latest = useRef(onAdjust);
	latest.current = onAdjust;
	const [ledger] = useState(() => {
		const held: TapLedger = createTapLedger(today.approaches, (deltas) => {
			latest.current(deltas).then(
				// a closed day never reopens, so a write still in flight when it shut cannot clear it
				() =>
					setFailure((standing) =>
						standing?.reason === "closed" ? standing : null,
					),
				(error) => {
					if (isDayLocked(error)) {
						setFailure(failed("closed"));
						return;
					}
					held.requeue(deltas);
					setFailure((standing) =>
						standing?.reason === "closed"
							? standing
							: failed("unsaved")(standing),
					);
				},
			);
		});
		return held;
	});
	const counts = useSyncExternalStore(
		ledger.subscribe,
		ledger.counts,
		ledger.counts,
	);

	useEffect(() => {
		ledger.reseed(today.approaches);
	}, [ledger, today.approaches]);

	useEffect(() => {
		if (failure?.reason === "closed") ledger.close();
	}, [ledger, failure]);

	// leaving the screen, or the page, sends the taps now: the window would outlive either
	useEffect(() => {
		const onHidden = () => {
			if (document.visibilityState === "hidden") ledger.flushNow();
		};
		document.addEventListener("visibilitychange", onHidden);
		window.addEventListener("pagehide", ledger.flushNow);
		return () => {
			document.removeEventListener("visibilitychange", onHidden);
			window.removeEventListener("pagehide", ledger.flushNow);
			ledger.flushNow();
		};
	}, [ledger]);

	return { counts, failure, tap: ledger.tap };
}
