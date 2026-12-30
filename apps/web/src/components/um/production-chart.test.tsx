// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartMonth, DateSpan } from "@/carrier/performance.server";
import { ProductionChart, yDomain } from "./production-chart";

const chart: ChartMonth[] = Array.from({ length: 12 }, (_, index) => ({
	month: `2026-${String(index + 1).padStart(2, "0")}`,
	api: index < 9 ? 100_000 : null,
	lastYear: 80_000,
	target: 600_000,
}));

function mount(range?: DateSpan | null) {
	render(
		<ProductionChart
			chart={chart}
			currentMonth="2026-06"
			currentYear="2026"
			range={range}
			targetMonthly={600_000}
			title="Issued sales by month"
		/>,
	);
}

const shade = () => document.querySelector(".recharts-reference-area");

describe("ProductionChart, a custom range", () => {
	/** jsdom lays nothing out, so recharts would measure its container at nothing and draw nothing */
	beforeEach(() => {
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			width: 960,
			height: 240,
		} as DOMRect);
	});
	afterEach(() => vi.restoreAllMocks());

	it("shades the months the range reaches into and names it for a screen reader", () => {
		mount({ start: "2026-03-10", end: "2026-06-30" });
		expect(shade()).not.toBeNull();
		expect(
			screen.getByText(
				"The shaded months hold the range picked, 10 Mar – 30 Jun 2026.",
			),
		).toBeInTheDocument();
	});

	it("shades the chart year's part of a range that starts the year before", () => {
		mount({ start: "2025-11-01", end: "2026-02-28" });
		expect(shade()).not.toBeNull();
		expect(
			screen.getByText(
				"The shaded months hold the range picked, 1 Nov 2025 – 28 Feb 2026.",
			),
		).toBeInTheDocument();
	});

	it("shades nothing and names nothing without a range", () => {
		mount(null);
		expect(shade()).toBeNull();
		expect(screen.queryByText(/shaded months/)).toBeNull();
	});
});

describe("ProductionChart, its lines and scale", () => {
	beforeEach(() => {
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			width: 960,
			height: 240,
		} as DOMRect);
	});
	afterEach(() => vi.restoreAllMocks());

	it("names the lines this year and last on the current year's chart", () => {
		mount();
		expect(screen.getByText("This year")).toBeInTheDocument();
		expect(screen.getByText("Last year")).toBeInTheDocument();
		expect(
			screen.getByText(/^January: this year ₱100,000, last year ₱80,000$/),
		).toBeInTheDocument();
	});

	it("names the lines by their years on a past year's chart", () => {
		render(
			<ProductionChart
				chart={chart.map((month) => ({
					...month,
					month: month.month.replace("2026", "2025"),
				}))}
				currentMonth="2025-06"
				currentYear="2026"
				range={{ start: "2025-03-01", end: "2025-06-30" }}
				targetMonthly={600_000}
				title="Issued sales by month"
			/>,
		);
		expect(screen.getByText("2025")).toBeInTheDocument();
		expect(screen.getByText("2024")).toBeInTheDocument();
		expect(screen.queryByText("This year")).toBeNull();
		expect(
			screen.getByText(/^January: 2025 ₱100,000, 2024 ₱80,000$/),
		).toBeInTheDocument();
	});
});

// jsdom measures no text, so recharts draws no tick to read; the domain handed to it is the reading
describe("yDomain", () => {
	const zeroes = chart.map((month, index) => ({
		...month,
		api: index < 9 ? 0 : null,
		lastYear: 0,
	}));

	it("runs an all-zero chart from ₱0 up to the target", () => {
		expect(yDomain(zeroes, 600_000)).toEqual([0, 600_000]);
	});

	it("leaves a chart with any figure, or no target, to recharts' own scale", () => {
		expect(yDomain(chart, 600_000)).toBeUndefined();
		expect(
			yDomain(
				zeroes.map((month, index) =>
					index === 0 ? { ...month, lastYear: 5_000 } : month,
				),
				600_000,
			),
		).toBeUndefined();
		expect(yDomain(zeroes, 0)).toBeUndefined();
	});
});
