import {
	type MouseEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useRef,
} from "react";

/** hold-to-repeat, as decided: 400 ms to the first repeat, 150 ms after, 50 ms past a 2 s hold */
const FIRST_REPEAT_MS = 400;
const REPEAT_MS = 150;
const FAST_REPEAT_MS = 50;
const FAST_AFTER_MS = 2000;
/** how far a finger may drift and still be a still hold; past it the gesture is a scroll */
const SLOP_PX = 10;

export interface HoldHandlers {
	onPointerDown(event: PointerEvent<HTMLElement>): void;
	onPointerMove(event: PointerEvent<HTMLElement>): void;
	onPointerUp(): void;
	onPointerCancel(): void;
	onPointerLeave(): void;
	onBlur(): void;
	onClick(event: MouseEvent<HTMLElement>): void;
}

/**
 * one press of a button, then a repeat that speeds up while it is held. the button lets a vertical
 * swipe scroll (`touch-pan-y`), so a finger landing may be a scroll starting: a pointer press counts
 * at its release, or at the hold once it has stayed still that long, and a finger that moves past
 * the slop — or a pointercancel, the browser taking the gesture — ends it having counted nothing
 * more. the click a pointer press ends in is skipped. any other click steps once: keyboard sends
 * detail 0, but a screen-reader double-tap or switch control can send detail 1 with no pointer
 * press before it, so detail alone can't tell them apart. `settle` runs once a press that stepped
 * is over, and never between repeats. while `disabled` a pointer press starts no hold, and one
 * running when it turns true ends there, as a finger moved off would.
 */
export function useHoldRepeat(
	step: () => void,
	settle: () => void,
	disabled: boolean,
): HoldHandlers {
	const latest = useRef(step);
	latest.current = step;
	const latestSettle = useRef(settle);
	latestSettle.current = settle;
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	// where the finger landed; undefined once the press is over
	const origin = useRef<{ x: number; y: number }>(undefined);
	// the hold has begun stepping, so its release has nothing left to count
	const holding = useRef(false);
	// a pointer press already stepped or was given up; the click it ends in is not a second one
	const pressed = useRef(false);

	const end = useCallback(() => {
		if (timer.current !== undefined) clearTimeout(timer.current);
		timer.current = undefined;
	}, []);

	useEffect(() => end, [end]);

	const begin = useCallback(() => {
		const heldSince = Date.now();
		const again = () => {
			holding.current = true;
			latest.current();
			const held = Date.now() - heldSince;
			timer.current = setTimeout(
				again,
				held >= FAST_AFTER_MS ? FAST_REPEAT_MS : REPEAT_MS,
			);
		};
		timer.current = setTimeout(again, FIRST_REPEAT_MS);
	}, []);

	/** the press is over; `count` says whether a press not yet held takes its one step */
	const finish = useCallback(
		(count: boolean) => {
			if (origin.current === undefined) return;
			origin.current = undefined;
			end();
			if (!holding.current && !count) return;
			if (!holding.current) latest.current();
			holding.current = false;
			latestSettle.current();
		},
		[end],
	);

	useEffect(() => {
		if (disabled) finish(false);
	}, [disabled, finish]);

	return {
		onPointerDown(event) {
			if (event.button !== 0) return;
			pressed.current = true;
			end();
			holding.current = false;
			if (disabled) return;
			origin.current = { x: event.clientX, y: event.clientY };
			begin();
		},
		onPointerMove(event) {
			if (origin.current === undefined) return;
			const drift = Math.hypot(
				event.clientX - origin.current.x,
				event.clientY - origin.current.y,
			);
			if (drift > SLOP_PX) finish(false);
		},
		onPointerUp() {
			finish(true);
		},
		onPointerCancel() {
			// a cancelled press ends in no click
			pressed.current = false;
			finish(false);
		},
		onPointerLeave() {
			finish(false);
		},
		onBlur() {
			finish(false);
		},
		onClick(event) {
			const followsPress = pressed.current;
			pressed.current = false;
			// a keyboard click (detail 0) never ends a pointer press, so a flag left by a press
			// released off the button can't swallow it
			if (followsPress && event.detail !== 0) return;
			latest.current();
			latestSettle.current();
		},
	};
}
