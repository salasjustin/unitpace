// @vitest-environment jsdom
import "@/testing/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { AgentHome } from "./agent-home";
import { ApproachesCounter } from "./approaches-counter";
import { DayLockedError } from "./day-locked";
import { dateLineLabel } from "./format";
import { FLUSH_AFTER_MS } from "./tap-ledger";

// the spy counts Home's own renders: it labels the date line on every one of them
vi.mock(import("./format"), { spy: true });

const TODAY: ApproachDay = {
	date: "2026-09-16",
	approaches: { plain: 7, sell: 3, hire: 2, invite: 0 },
};

/** the four kinds above, added */
const TOTAL = "12";

/** the tally the card heads with: the one node in it holding a bare number */
const total = () =>
	within(screen.getByRole("region", { name: "Approaches" })).getByText(/^\d+$/)
		.textContent;
const press = (name: string) => screen.getByRole("button", { name });
const split = (phrase: string) => screen.queryByText(phrase);

function mount(today: ApproachDay = TODAY) {
	const onAdjust = vi.fn(async () => {});
	const card = (day: ApproachDay) => (
		<ApproachesCounter onAdjust={onAdjust} today={day} />
	);
	const view = render(card(today));
	return {
		onAdjust,
		reread: (day: ApproachDay) => view.rerender(card(day)),
		leave: view.unmount,
	};
}

it("heads the card with the day's total and splits it by kind", () => {
	mount();

	expect(
		screen.getByRole("region", { name: "Approaches" }),
	).toBeInTheDocument();
	expect(total()).toBe(TOTAL);
	// invite counted nothing, so it is not in the phrase at all
	expect(split("7 plain, 3 sell, 2 hire")).toBeInTheDocument();
});

it("splits nothing on a day that counted nothing", () => {
	mount({
		date: TODAY.date,
		approaches: { plain: 0, sell: 0, hire: 0, invite: 0 },
	});

	expect(total()).toBe("0");
	expect(screen.queryByText(/plain/)).toBeNull();
});

it("offers the plain approach and the three purposes, in the board's order", () => {
	mount();

	const order = ["Approach", "Sell", "Hire", "Invite", "Undo"];
	expect(screen.getAllByRole("button")).toEqual(
		order.map((name) => screen.getByRole("button", { name })),
	);
});

describe("one tap", () => {
	afterEach(() => vi.useRealTimers());

	it("counts under the kind pressed, before any write goes out", async () => {
		const user = userEvent.setup();
		const { onAdjust } = mount();

		await user.click(press("Sell"));

		expect(total()).toBe("13");
		expect(split("7 plain, 4 sell, 2 hire")).toBeInTheDocument();
		expect(onAdjust).not.toHaveBeenCalled();
	});

	it("carries the pressed purpose out to the write, and no other kind", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust } = mount();

		await user.click(press("Hire"));
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});

		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ hire: 1 });
	});

	it("names the new total to a screen reader once the press is over", async () => {
		const user = userEvent.setup();
		mount();

		await user.click(press("Approach"));

		const said = screen.getByText("Approaches 13").closest("[role='status']");
		expect(said).toHaveAttribute("aria-live", "polite");
		expect(said).toHaveClass("sr-only");
	});

	it("names a total it has already named, as a new node", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { reread } = mount();

		await user.click(press("Approach"));
		const first = screen.getByText("Approaches 13");
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});
		// a read that landed before the write did: the tally drops back with nothing settling to say so
		reread({ date: TODAY.date, approaches: { ...TODAY.approaches } });
		expect(total()).toBe(TOTAL);

		await user.click(press("Approach"));

		const second = screen.getByText("Approaches 13");
		expect(second).not.toBe(first);
		expect(first).not.toBeInTheDocument();
	});

	it("takes the day the write answers with, without counting the tap twice", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { reread } = mount();

		await user.click(press("Invite"));
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});
		// the um corrected the day under the tap, so the read back is not what the screen guessed
		reread({
			date: TODAY.date,
			approaches: { plain: 9, sell: 3, hire: 2, invite: 1 },
		});

		expect(total()).toBe("15");
	});
});

describe("a held burst", () => {
	afterEach(() => vi.useRealTimers());

	it("writes once, carrying every tap the hold counted", async () => {
		vi.useFakeTimers();
		const { onAdjust } = mount();
		const approach = press("Approach");

		fireEvent.pointerDown(approach, { button: 0, clientX: 40, clientY: 40 });
		// 400 ms to the hold, then 150 ms to each repeat after it
		act(() => {
			vi.advanceTimersByTime(400 + 150 + 150);
		});
		fireEvent.pointerUp(approach);
		fireEvent.click(approach, { detail: 1 });

		expect(total()).toBe("15");
		expect(onAdjust).not.toHaveBeenCalled();
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});
		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ plain: 3 });
	});
});

describe("leaving before the write goes", () => {
	/** jsdom never hides its document, so the test stands in for the browser */
	function hide() {
		vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
	}

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it("sends the taps still waiting when the counter unmounts", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust, leave } = mount();

		await user.click(press("Hire"));
		expect(onAdjust).not.toHaveBeenCalled();
		leave();
		vi.advanceTimersByTime(FLUSH_AFTER_MS);

		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ hire: 1 });
	});

	it("sends the taps waiting at once when the page is hidden, not after the window", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust } = mount();

		await user.click(press("Sell"));
		act(() => hide());

		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ sell: 1 });
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});
		expect(onAdjust).toHaveBeenCalledOnce();
	});

	it("sends the taps waiting when the page is torn down", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust } = mount();

		await user.click(press("Invite"));
		act(() => {
			window.dispatchEvent(new Event("pagehide"));
		});

		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ invite: 1 });
	});

	it("sends the taps once in all when the page is hidden and then the counter unmounts", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust, leave } = mount();

		await user.click(press("Approach"));
		act(() => hide());
		leave();
		vi.advanceTimersByTime(FLUSH_AFTER_MS);

		expect(onAdjust).toHaveBeenCalledExactlyOnceWith({ plain: 1 });
	});
});

describe("Undo", () => {
	afterEach(() => vi.useRealTimers());

	it("takes back the last tap, under the kind it was made with", async () => {
		const user = userEvent.setup();
		mount();

		await user.click(press("Hire"));
		await user.click(press("Sell"));
		await user.click(press("Undo"));

		expect(total()).toBe("13");
		expect(split("7 plain, 3 sell, 3 hire")).toBeInTheDocument();
	});

	it("nets a tap and its undo out of the write altogether", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust } = mount();

		await user.click(press("Sell"));
		await user.click(press("Undo"));
		await act(async () => {
			vi.advanceTimersByTime(FLUSH_AFTER_MS);
		});

		expect(onAdjust).not.toHaveBeenCalled();
		expect(total()).toBe(TOTAL);
	});

	it("is dead until this screen has counted something to take back", async () => {
		const user = userEvent.setup();
		const { onAdjust } = mount();
		const undo = press("Undo");
		expect(undo).toHaveAttribute("aria-disabled", "true");

		await user.click(undo);

		expect(total()).toBe(TOTAL);
		await user.click(press("Sell"));
		expect(press("Undo")).toHaveAttribute("aria-disabled", "false");
		await user.click(press("Undo"));
		expect(press("Undo")).toHaveAttribute("aria-disabled", "true");
		expect(onAdjust).not.toHaveBeenCalled();
	});
});

describe("a write that did not land", () => {
	afterEach(() => vi.useRealTimers());

	/** a tap whose flush the write refuses; `again` is the next one on the same screen */
	async function tapAndFlush(rejection: Error) {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const { onAdjust } = mount();
		const again = async (next?: Error) => {
			if (next) onAdjust.mockRejectedValueOnce(next);
			await user.click(press("Approach"));
			await act(async () => {
				vi.advanceTimersByTime(FLUSH_AFTER_MS);
			});
		};
		await again(rejection);
		return { onAdjust, again };
	}

	it("says it didn't save, leaves the presses live, and sends again with the next tap", async () => {
		const { onAdjust, again } = await tapAndFlush(new Error("network down"));

		expect(
			screen.getByText("That didn't save. Your next tap sends it again."),
		).toBeInTheDocument();
		const approach = press("Approach");
		expect(approach).toHaveAttribute("aria-disabled", "false");
		expect(approach).not.toHaveAttribute("aria-describedby");

		await again();

		expect(onAdjust).toHaveBeenLastCalledWith({ plain: 2 });
	});

	it("reads a second failure like the first: the same message, as a new node", async () => {
		const { again } = await tapAndFlush(new Error("network down"));
		const first = screen.getByText(
			"That didn't save. Your next tap sends it again.",
		);

		await again(new Error("network down"));

		const second = screen.getByText(
			"That didn't save. Your next tap sends it again.",
		);
		expect(second).not.toBe(first);
		expect(first).not.toBeInTheDocument();
		expect(second.closest("[role='status']")).toHaveAttribute(
			"aria-live",
			"polite",
		);
	});

	it("says the day closed on a locked day, and locks every press against the message", async () => {
		const { onAdjust, again } = await tapAndFlush(new DayLockedError());

		const message = screen.getByText(
			"Midnight passed and the day closed. These taps weren't counted.",
		);
		const presses = screen.getAllByRole("button");
		expect(presses).toHaveLength(5);
		for (const locked of presses) {
			expect(locked).toHaveAttribute("aria-disabled", "true");
			expect(locked).toHaveAttribute("aria-describedby", message.id);
		}

		// a locked day counts nothing more, and nothing more is sent
		onAdjust.mockClear();
		await again();
		expect(total()).toBe("13");
		expect(onAdjust).not.toHaveBeenCalled();
	});
});

describe("a tap on Home", () => {
	/** how many times Home has rendered: it labels the date line on every one */
	const homeRenders = () => vi.mocked(dateLineLabel).mock.calls.length;

	it("re-renders the counter alone, leaving the cards beside it as they stand", async () => {
		const user = userEvent.setup();
		const home = (day: ApproachDay) => (
			<AgentHome
				helpers={[]}
				loggable={[]}
				onAdjust={vi.fn(async () => {})}
				onLog={vi.fn(async () => ({ ok: true }) as const)}
				onSchedule={vi.fn(async () => ({ ok: true }) as const)}
				occupations={[]}
				today={day}
			/>
		);
		const view = render(home(TODAY));
		const stood = homeRenders();

		await user.click(press("Approach"));

		expect(total()).toBe("13");
		expect(homeRenders()).toBe(stood);
		// the count above is a live reading: a render of Home's own does move it
		view.rerender(home({ ...TODAY, date: "2026-09-17" }));
		expect(homeRenders()).toBeGreaterThan(stood);
	});
});
