import type {
	ApproachDeltas,
	ApproachKind,
	ApproachTally,
} from "@/activity/funnels";

/** taps land in one write this long after the last of them, not one write per tap */
export const FLUSH_AFTER_MS = 500;

export interface TapLedger {
	/** react subscribes here; the callback fires on every change to `counts()` */
	subscribe(onChange: () => void): () => void;
	/** what the screen shows: the day as read, plus every tap since */
	counts(): ApproachTally;
	tap(kind: ApproachKind, step: number): void;
	/**
	 * a write came back refused for a reason the next one may not hit; its deltas go back in the
	 * queue so the next tap carries them. no timer is set — a screen nobody is tapping does not
	 * retry on its own.
	 */
	requeue(deltas: ApproachDeltas): void;
	/** a fresh read of the day landed; taps not yet sent stay on top of it */
	reseed(counts: ApproachTally): void;
	/** send what is waiting now rather than after the quiet window; a no-op when nothing is */
	flushNow(): void;
	/** drop the waiting taps without sending them, now or on a later flush */
	close(): void;
}

function shift(counts: ApproachTally, by: ApproachDeltas): ApproachTally {
	return {
		plain: counts.plain + (by.plain ?? 0),
		sell: counts.sell + (by.sell ?? 0),
		hire: counts.hire + (by.hire ?? 0),
		invite: counts.invite + (by.invite ?? 0),
	};
}

/** deltas that would move nothing; a net-zero burst is not worth a d1 row write */
function movesNothing(deltas: ApproachDeltas): boolean {
	return Object.values(deltas).every((step) => step === 0);
}

/**
 * the day's approaches under each kind as the screen holds them between writes. a tap moves the
 * count on screen at once and joins a pending delta; the delta goes out as one `flush` once the
 * tapping stops. a tap that would show a negative is refused outright, so neither the screen nor
 * the write ever carries one.
 */
export function createTapLedger(
	seed: ApproachTally,
	flush: (deltas: ApproachDeltas) => void,
	quietMs: number = FLUSH_AFTER_MS,
): TapLedger {
	let day = seed;
	/** every tap since `day` was read, those already sent included */
	let applied: ApproachDeltas = {};
	/** the taps not yet sent */
	let waiting: ApproachDeltas = {};
	let shown = day;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const listeners = new Set<() => void>();

	const announce = () => {
		shown = shift(day, applied);
		for (const listener of listeners) listener();
	};

	const send = () => {
		if (timer !== undefined) clearTimeout(timer);
		timer = undefined;
		const going = waiting;
		waiting = {};
		if (!movesNothing(going)) flush(going);
	};

	return {
		subscribe(onChange) {
			listeners.add(onChange);
			return () => {
				listeners.delete(onChange);
			};
		},
		counts: () => shown,
		tap(kind, step) {
			if (shown[kind] + step < 0) return;
			applied = { ...applied, [kind]: (applied[kind] ?? 0) + step };
			waiting = { ...waiting, [kind]: (waiting[kind] ?? 0) + step };
			if (timer !== undefined) clearTimeout(timer);
			timer = setTimeout(send, quietMs);
			announce();
		},
		requeue(deltas) {
			const back: ApproachDeltas = { ...waiting };
			for (const [kind, step] of Object.entries(deltas) as [
				ApproachKind,
				number,
			][])
				back[kind] = (back[kind] ?? 0) + step;
			waiting = back;
		},
		reseed(counts) {
			day = counts;
			// the fresh read already carries everything sent, so only what is still waiting sits on top
			applied = { ...waiting };
			announce();
		},
		flushNow: send,
		close() {
			if (timer !== undefined) clearTimeout(timer);
			timer = undefined;
			waiting = {};
		},
	};
}
