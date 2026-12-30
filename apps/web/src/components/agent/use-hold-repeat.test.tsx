// @vitest-environment jsdom
import "@/testing/dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHoldRepeat } from "./use-hold-repeat";

function Press({
	step,
	settle,
	disabled,
}: {
	step: () => void;
	settle: () => void;
	disabled: boolean;
}) {
	const hold = useHoldRepeat(step, settle, disabled);
	return (
		<button type="button" {...hold}>
			One more
		</button>
	);
}

function mount() {
	const step = vi.fn();
	const settle = vi.fn();
	const press = (disabled: boolean) => (
		<Press disabled={disabled} settle={settle} step={step} />
	);
	const { rerender } = render(press(false));
	return {
		step,
		settle,
		disable: () => rerender(press(true)),
		button: screen.getByRole("button", { name: "One more" }),
	};
}

describe("one press, however it arrives", () => {
	it("steps once for a click no pointer press came before, as assistive tech can send", () => {
		const { button, step, settle } = mount();

		fireEvent.click(button, { detail: 1 });
		expect(step).toHaveBeenCalledOnce();
		expect(settle).toHaveBeenCalledOnce();
	});

	it("steps once for a pointer press, at its release, not again for the click it ends in", () => {
		const { button, step, settle } = mount();

		fireEvent.pointerDown(button, { button: 0 });
		// a finger landing may be the start of a scroll, so it counts nothing yet
		expect(step).not.toHaveBeenCalled();
		fireEvent.pointerUp(button);
		fireEvent.click(button, { detail: 1 });
		expect(step).toHaveBeenCalledOnce();
		expect(settle).toHaveBeenCalledOnce();
	});

	it("steps once for Enter", async () => {
		const { button, step, settle } = mount();

		button.focus();
		await userEvent.keyboard("{Enter}");
		expect(step).toHaveBeenCalledOnce();
		expect(settle).toHaveBeenCalledOnce();
	});
});

describe("hold to count", () => {
	afterEach(() => vi.useRealTimers());

	const press = (button: HTMLElement) =>
		fireEvent.pointerDown(button, { button: 0, clientX: 40, clientY: 40 });
	const wait = (ms: number) =>
		act(() => {
			vi.advanceTimersByTime(ms);
		});

	it("repeats while a still finger holds, and settles once at release", () => {
		vi.useFakeTimers();
		const { button, step, settle } = mount();

		press(button);
		// 400 ms to the hold, then 150 ms to each repeat after it
		wait(400 + 150 + 150);
		expect(step).toHaveBeenCalledTimes(3);
		expect(settle).not.toHaveBeenCalled();
		fireEvent.pointerUp(button);
		fireEvent.click(button, { detail: 1 });
		expect(step).toHaveBeenCalledTimes(3);
		expect(settle).toHaveBeenCalledOnce();
	});

	it("speeds to a repeat every 50 ms once held past 2 s", () => {
		vi.useFakeTimers();
		const { button, step } = mount();

		press(button);
		// 400 ms, then 150 ms repeats: the eleventh step lands at 1900 ms, the twelfth at 2050
		wait(2050);
		expect(step).toHaveBeenCalledTimes(12);
		wait(50 * 4);
		expect(step).toHaveBeenCalledTimes(16);
	});

	it("keeps counting through a finger's small tremble", () => {
		vi.useFakeTimers();
		const { button, step } = mount();

		press(button);
		fireEvent.pointerMove(button, { clientX: 42, clientY: 43 });
		wait(400);
		expect(step).toHaveBeenCalledOnce();
	});

	it("counts nothing for a finger that moves off to scroll, even once it lifts", () => {
		vi.useFakeTimers();
		const { button, step, settle } = mount();

		press(button);
		fireEvent.pointerMove(button, { clientX: 40, clientY: 64 });
		wait(2000);
		fireEvent.pointerUp(button);
		fireEvent.click(button, { detail: 1 });
		expect(step).not.toHaveBeenCalled();
		expect(settle).not.toHaveBeenCalled();
	});

	it("stops a running hold the moment the finger moves off, keeping what it counted", () => {
		vi.useFakeTimers();
		const { button, step, settle } = mount();

		press(button);
		wait(400 + 150);
		expect(step).toHaveBeenCalledTimes(2);
		fireEvent.pointerMove(button, { clientX: 40, clientY: 10 });
		expect(settle).toHaveBeenCalledOnce();
		wait(1000);
		expect(step).toHaveBeenCalledTimes(2);
	});

	it("stops when the browser takes the gesture for a scroll", () => {
		vi.useFakeTimers();
		const { button, step } = mount();

		press(button);
		fireEvent.pointerCancel(button);
		wait(2000);
		expect(step).not.toHaveBeenCalled();
	});

	it("ends a hold the moment it is disabled, settling what it counted", () => {
		vi.useFakeTimers();
		const { button, step, settle, disable } = mount();

		press(button);
		wait(400 + 150);
		expect(step).toHaveBeenCalledTimes(2);
		disable();
		expect(settle).toHaveBeenCalledOnce();
		expect(vi.getTimerCount()).toBe(0);

		// the finger still down lifts later, into nothing
		fireEvent.pointerUp(button);
		fireEvent.click(button, { detail: 1 });
		expect(step).toHaveBeenCalledTimes(2);
		expect(settle).toHaveBeenCalledOnce();

		// nor does a fresh press on a disabled control start one
		press(button);
		expect(vi.getTimerCount()).toBe(0);
	});
});
