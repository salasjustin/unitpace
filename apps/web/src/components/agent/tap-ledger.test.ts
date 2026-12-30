import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApproachTally } from "@/activity/funnels";
import { createTapLedger, FLUSH_AFTER_MS } from "./tap-ledger";

const nothingCounted: ApproachTally = {
	plain: 0,
	sell: 0,
	hire: 0,
	invite: 0,
};

describe("createTapLedger", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("sends a burst of taps as one write carrying the net delta", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		for (const step of [1, 1, 1, -1, 1]) ledger.tap("plain", step);
		ledger.tap("sell", 1);
		expect(flush).not.toHaveBeenCalled();

		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenCalledTimes(1);
		expect(flush).toHaveBeenCalledWith({ plain: 3, sell: 1 });
	});

	it("accumulates the plain approach and every purpose beside it", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("plain", 6);
		ledger.tap("sell", 3);
		ledger.tap("hire", 2);
		ledger.tap("invite", 1);

		expect(ledger.counts()).toEqual({
			plain: 6,
			sell: 3,
			hire: 2,
			invite: 1,
		});
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenCalledExactlyOnceWith({
			plain: 6,
			sell: 3,
			hire: 2,
			invite: 1,
		});
	});

	it("restarts the quiet stretch on each tap, so only the last one sets the write off", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("hire", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS - 1);
		ledger.tap("hire", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS - 1);
		expect(flush).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(flush).toHaveBeenCalledExactlyOnceWith({ hire: 2 });
	});

	it("refuses a minus that would show a negative, on screen and in the write", () => {
		const flush = vi.fn();
		const ledger = createTapLedger({ ...nothingCounted, invite: 1 }, flush);

		ledger.tap("invite", -1);
		ledger.tap("invite", -1);
		ledger.tap("sell", -1);
		expect(ledger.counts()).toEqual(nothingCounted);

		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenCalledExactlyOnceWith({ invite: -1 });
	});

	it("writes nothing when the burst nets out to no change", () => {
		const flush = vi.fn();
		const ledger = createTapLedger({ ...nothingCounted, sell: 2 }, flush);

		ledger.tap("sell", 1);
		ledger.tap("sell", -1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);

		expect(flush).not.toHaveBeenCalled();
		expect(ledger.counts().sell).toBe(2);
	});

	it("keeps unsent taps on top of a fresh read of the day", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("plain", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		ledger.tap("plain", 1);
		// the write landed and the route read the day back with it
		ledger.reseed({ ...nothingCounted, plain: 1 });

		expect(ledger.counts().plain).toBe(2);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenLastCalledWith({ plain: 1 });
	});

	it("carries a refused write's deltas out with the next tap, once", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("sell", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		ledger.requeue({ sell: 1 });
		// the count still stands: the refusal took the write, not the tap
		expect(ledger.counts().sell).toBe(1);

		vi.advanceTimersByTime(FLUSH_AFTER_MS * 10);
		expect(flush).toHaveBeenCalledTimes(1);

		ledger.tap("sell", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenLastCalledWith({ sell: 2 });
		expect(ledger.counts().sell).toBe(2);
	});

	it("keeps a refused write outstanding across a fresh read of the day", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("hire", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		ledger.requeue({ hire: 1 });
		// the day is re-read and, the write having been refused, comes back without the tap
		ledger.reseed(nothingCounted);

		expect(ledger.counts().hire).toBe(1);
		ledger.tap("hire", 1);
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenLastCalledWith({ hire: 2 });
	});

	it("tells its subscriber about every tap, and stops once it unsubscribes", () => {
		const ledger = createTapLedger(nothingCounted, vi.fn());
		const onChange = vi.fn();
		const unsubscribe = ledger.subscribe(onChange);

		ledger.tap("invite", 1);
		expect(onChange).toHaveBeenCalledTimes(1);
		unsubscribe();
		ledger.tap("invite", 1);
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it("drops the waiting write when it closes", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("hire", 1);
		ledger.close();
		vi.advanceTimersByTime(FLUSH_AFTER_MS);

		expect(flush).not.toHaveBeenCalled();
	});

	it("sends what is waiting at once when flushed now, and never sends it again", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("sell", 1);
		ledger.flushNow();
		expect(flush).toHaveBeenCalledExactlyOnceWith({ sell: 1 });

		ledger.flushNow();
		vi.advanceTimersByTime(FLUSH_AFTER_MS);
		expect(flush).toHaveBeenCalledOnce();
	});

	it("sends nothing when flushed now after it closed", () => {
		const flush = vi.fn();
		const ledger = createTapLedger(nothingCounted, flush);

		ledger.tap("hire", 1);
		ledger.close();
		ledger.flushNow();

		expect(flush).not.toHaveBeenCalled();
	});
});
