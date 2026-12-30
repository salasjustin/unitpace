// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type {
	Bounds,
	DateSpan,
	PerformanceScope,
} from "@/carrier/performance.server";
import {
	type PeriodChoice,
	PeriodSwitch,
	SegmentedSwitch,
} from "./segmented-switch";

describe("SegmentedSwitch", () => {
	it("keeps the label's type role off the item that sets text-sm", () => {
		render(
			<SegmentedSwitch
				label="Period"
				onChange={() => {}}
				options={[
					{ value: "day", label: "Day" },
					{ value: "week", label: "Week" },
				]}
				value="day"
			/>,
		);
		const day = screen.getByRole("radio", { name: "Day" });
		// tailwind emits the roles ahead of the stock sizes, so text-sm wins wherever they share
		// an element; the role only lands on a child of the vendored item
		expect(day).not.toHaveClass("text-note");
		expect(within(day).getByText("Day")).toHaveClass("text-note");
	});

	it("selects on arrow keys, so the checked option follows focus", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		function Period() {
			const [value, setValue] = useState<"month" | "year">("month");
			return (
				<SegmentedSwitch
					label="Period"
					onChange={(next) => {
						onChange(next);
						setValue(next);
					}}
					options={[
						{ value: "month", label: "Month to date" },
						{ value: "year", label: "Year to date" },
					]}
					value={value}
				/>
			);
		}
		render(<Period />);
		const month = screen.getByRole("radio", { name: "Month to date" });
		const year = screen.getByRole("radio", { name: "Year to date" });

		await user.tab();
		expect(month).toHaveFocus();
		// held, as a real press is: radix moves focus a tick after keydown and selects only while the arrow is down
		await user.keyboard("{ArrowRight>}");
		expect(year).toHaveFocus();
		expect(onChange).toHaveBeenLastCalledWith("year");
		expect(year).toBeChecked();
		expect(month).not.toBeChecked();

		await user.keyboard("{/ArrowRight}{ArrowLeft>}");
		expect(onChange).toHaveBeenLastCalledWith("month");
		expect(month).toBeChecked();
		expect(year).not.toBeChecked();
	});
});

const BOUNDS: Bounds = { earliest: "2026-09-03", latest: "2026-09-18" };
const MONTH: DateSpan = { start: "2026-09-01", end: "2026-09-18" };

function mountPeriod({
	scope = "month",
	period = MONTH,
	bounds = BOUNDS,
}: {
	scope?: PerformanceScope;
	period?: DateSpan;
	bounds?: Bounds | null;
} = {}) {
	const onPeriodChange = vi.fn<(choice: PeriodChoice) => void>();
	render(
		<PeriodSwitch
			bounds={bounds}
			onPeriodChange={onPeriodChange}
			period={period}
			scope={scope}
		/>,
	);
	return { onPeriodChange, user: userEvent.setup() };
}

const radio = (name: string) => screen.getByRole("radio", { name });
const picker = () => screen.queryByRole("dialog", { name: "Custom range" });
// day-picker names each day in full, and puts `Today, ` ahead of the real today
const day = (words: string) =>
	screen.getByRole("button", { name: new RegExp(`${words}, 2026`) });
const apply = () => screen.getByRole("button", { name: "Apply" });

describe("PeriodSwitch", () => {
	it("reports month and year as the scope alone", async () => {
		const { onPeriodChange, user } = mountPeriod();
		await user.click(radio("Year to date"));
		expect(onPeriodChange).toHaveBeenLastCalledWith({ scope: "year" });
		expect(picker()).toBeNull();
	});

	it("opens the picker on Custom, which stays checked while it is open", async () => {
		const { onPeriodChange, user } = mountPeriod();
		await user.click(radio("Custom"));
		expect(picker()).toBeInTheDocument();
		expect(radio("Custom")).toBeChecked();
		expect(onPeriodChange).not.toHaveBeenCalled();
	});

	it.each([
		// held then let go, as a real press is: radix selects only while the arrow is down
		["right from Year to date", "year", "{ArrowRight>}{/ArrowRight}"],
		["left from Month to date", "month", "{ArrowLeft>}{/ArrowLeft}"],
	] as const)(
		"moves focus onto Custom on an arrow %s, opening nothing",
		async (_, scope, arrow) => {
			const { onPeriodChange, user } = mountPeriod({ scope });
			await user.tab();
			await user.keyboard(arrow);
			expect(radio("Custom")).toHaveFocus();
			expect(radio("Custom")).not.toBeChecked();
			expect(
				radio(scope === "year" ? "Year to date" : "Month to date"),
			).toBeChecked();
			expect(picker()).toBeNull();
			expect(onPeriodChange).not.toHaveBeenCalled();
		},
	);

	it.each(["{Enter}", " "])(
		"opens the picker on %s once an arrow has reached Custom",
		async (key) => {
			const { user } = mountPeriod({ scope: "year" });
			await user.tab();
			await user.keyboard("{ArrowRight>}{/ArrowRight}");
			await user.keyboard(key);
			expect(picker()).toBeInTheDocument();
			expect(radio("Custom")).toBeChecked();
		},
	);

	it.each([
		[
			"Cancel",
			(user: ReturnType<typeof userEvent.setup>) =>
				user.click(screen.getByRole("button", { name: "Cancel" })),
		],
		[
			"Escape",
			(user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
		],
	] as const)("hands focus back to Custom on %s", async (_, close) => {
		const { user } = mountPeriod({ scope: "year" });
		await user.tab();
		await user.keyboard("{ArrowRight>}{/ArrowRight}{Enter}");
		expect(picker()).toBeInTheDocument();
		await close(user);
		expect(picker()).toBeNull();
		expect(radio("Custom")).toHaveFocus();
	});

	it("disables every day outside the imported data", async () => {
		const { user } = mountPeriod();
		await user.click(radio("Custom"));
		expect(day("September 2nd")).toBeDisabled();
		expect(day("September 3rd")).toBeEnabled();
		expect(day("September 18th")).toBeEnabled();
		expect(day("September 19th")).toBeDisabled();
	});

	it("applies the two days picked in order, whichever was pressed first", async () => {
		const { onPeriodChange, user } = mountPeriod();
		await user.click(radio("Custom"));
		expect(apply()).toBeDisabled();
		await user.click(day("September 10th"));
		expect(apply()).toBeDisabled();
		await user.click(day("September 4th"));
		expect(screen.getByText("4 Sep – 10 Sep 2026")).toBeInTheDocument();
		await user.click(apply());
		expect(onPeriodChange).toHaveBeenCalledExactlyOnceWith({
			scope: "custom",
			from: "2026-09-04",
			to: "2026-09-10",
		});
		expect(picker()).toBeNull();
	});

	it("applies a single day pressed twice", async () => {
		const { onPeriodChange, user } = mountPeriod();
		await user.click(radio("Custom"));
		await user.click(day("September 5th"));
		await user.click(day("September 5th"));
		await user.click(apply());
		expect(onPeriodChange).toHaveBeenCalledExactlyOnceWith({
			scope: "custom",
			from: "2026-09-05",
			to: "2026-09-05",
		});
	});

	it.each([
		[
			"Cancel",
			(user: ReturnType<typeof userEvent.setup>) =>
				user.click(screen.getByRole("button", { name: "Cancel" })),
		],
		[
			"Escape",
			(user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
		],
	] as const)(
		"closes on %s with nothing changed and the scope in force checked",
		async (_, close) => {
			const { onPeriodChange, user } = mountPeriod();
			await user.click(radio("Custom"));
			await user.click(day("September 10th"));
			await close(user);
			expect(picker()).toBeNull();
			expect(radio("Month to date")).toBeChecked();
			expect(radio("Custom")).not.toBeChecked();
			expect(onPeriodChange).not.toHaveBeenCalled();
		},
	);

	it("disables Custom before anything is imported", () => {
		mountPeriod({ bounds: null });
		expect(radio("Custom")).toBeDisabled();
	});

	it("names the range in force, and reopens the picker on it", async () => {
		const { onPeriodChange, user } = mountPeriod({
			scope: "custom",
			period: { start: "2026-09-04", end: "2026-09-10" },
		});
		expect(radio("Custom")).toBeChecked();
		const range = screen.getByRole("button", {
			name: "Change the range, 4 Sep – 10 Sep 2026",
		});
		await user.click(range);
		expect(picker()).toBeInTheDocument();
		expect(
			within(picker() as HTMLElement).getByText("4 Sep – 10 Sep 2026"),
		).toBeInTheDocument();
		await user.click(apply());
		expect(onPeriodChange).toHaveBeenCalledExactlyOnceWith({
			scope: "custom",
			from: "2026-09-04",
			to: "2026-09-10",
		});
		expect(range).toHaveFocus();
	});

	it("closes the picker from the range button that opened it", async () => {
		const { user } = mountPeriod({
			scope: "custom",
			period: { start: "2026-09-04", end: "2026-09-10" },
		});
		const range = screen.getByRole("button", { name: /^Change the range/ });
		await user.click(range);
		expect(picker()).toBeInTheDocument();
		expect(range).toHaveAttribute("aria-expanded", "true");
		await user.click(range);
		expect(picker()).toBeNull();
		expect(range).toHaveAttribute("aria-expanded", "false");
	});

	it("hands focus back to the range button a press never focused, as in safari", async () => {
		const { user } = mountPeriod({
			scope: "custom",
			period: { start: "2026-09-04", end: "2026-09-10" },
		});
		const range = screen.getByRole("button", { name: /^Change the range/ });
		// a bare click event moves no focus, as safari's press on a button doesn't
		fireEvent.click(range);
		expect(range).not.toHaveFocus();
		expect(picker()).toBeInTheDocument();
		await user.keyboard("{Escape}");
		expect(picker()).toBeNull();
		expect(range).toHaveFocus();
	});
});
