// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartMonth, Performance } from "@/carrier/performance.server";
import { wholePesoLabel } from "@/components/import/format";
import {
	ProductionScreen,
	type ProductionScreenProps,
} from "./production-screen";

// jan to march, a gap nobody has pulled, july to september, then the months still ahead
const THIS_YEAR = [
	120_000,
	90_000,
	200_000,
	null,
	null,
	null,
	260_000,
	105_000,
	176_000,
	null,
	null,
	null,
];
const LAST_YEAR = [
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	150_000,
	160_000,
	180_000,
	200_000,
];

const chart: ChartMonth[] = THIS_YEAR.map((api, index) => ({
	month: `2026-${String(index + 1).padStart(2, "0")}`,
	api,
	lastYear: LAST_YEAR[index] ?? null,
	target: 600_000,
}));

const performance: Performance = {
	period: { start: "2026-09-01", end: "2026-09-15" },
	total: { api: 176_000, cases: 12 },
	target: {
		monthly: 600_000,
		months: 1,
		total: 600_000,
		perAgentMonthly: 100_000,
	},
	activeAgents: {
		count: 8,
		window: { start: "2025-10-01", end: "2026-09-15" },
		coveredFrom: "2025-10",
	},
	averageApi: 22_000,
	averageCaseSize: 14_666.67,
	byPlan: {
		plans: [
			{ napCode: "EP10", label: "PRULink Elite Protector 10", api: 61_000 },
			{
				napCode: "AAP",
				label: "PRULink Assurance Account Plus",
				api: 39_000,
			},
			{ napCode: "XP10", label: "PRULink Exact Protector 10", api: 37_000 },
			{ napCode: "PHP", label: "PRUHealth Prime", api: 35_000 },
		],
		rest: 4_000,
	},
	rookies: { agents: 3, api: 13_200 },
	everyoneElse: { agents: 9, api: 162_800 },
	production: { tree: [], total: { api: 0, cases: 0 } },
	persistency: { month: "2026-08", rate: 86, notEntered: 2 },
	chart,
	asOf: "2026-09-15",
	bounds: null,
};

// the chart names its lines this year and last against manila's year today
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 8, 23));
});
afterEach(() => {
	vi.useRealTimers();
});

function mount(
	over: Partial<Performance> = {},
	props: Partial<ProductionScreenProps> = {},
) {
	const all: ProductionScreenProps = {
		performance: { ...performance, ...over },
		scope: "month",
		onPeriodChange: vi.fn(),
		onSaveTargets: vi.fn(async () => ({ ok: true }) as const),
		recentSales: { rows: [], next: null },
		onLoadMore: vi.fn(async () => {}),
		...props,
	};
	render(<ProductionScreen {...all} />);
	return all;
}

/** the headline card, with the strip and the side panel inside it */
const headline = () =>
	within(screen.getByRole("region", { name: "Against target" }));

/** a figure's own box: its label, its value and the notes under it */
const figureFor = (label: string) =>
	within(headline().getByText(label).closest("div") as HTMLElement);

const period = (name: string) => screen.getByRole("radio", { name });

/** the drawn line for one series, found by the colour the config hands it */
const curveFor = (series: string) =>
	document.querySelector<SVGPathElement>(
		`path.recharts-line-curve[stroke="var(--color-${series})"]`,
	);

const paceMarker = () => document.querySelector<HTMLElement>("[data-pace]");

describe("ProductionScreen, the period toggle", () => {
	it("opens on the month to date", () => {
		mount();
		expect(period("Month to date")).toBeChecked();
		expect(period("Year to date")).not.toBeChecked();
	});

	it("reads year to date against the months its target covers, and reports a press back", async () => {
		const user = userEvent.setup();
		const { onPeriodChange } = mount(
			{
				period: { start: "2026-01-01", end: "2026-09-15" },
				total: { api: 1_690_000, cases: 118 },
				target: {
					monthly: 600_000,
					months: 9,
					total: 5_400_000,
					perAgentMonthly: 100_000,
				},
			},
			{ scope: "year" },
		);

		expect(period("Year to date")).toBeChecked();
		expect(headline().getByText("₱1.69M")).toBeVisible();
		expect(headline().getByText("of ₱5,400,000 team target")).toBeVisible();
		expect(headline().getByText("31%")).toBeVisible();
		// 258 of the 273 days january 1 to september 30
		expect(headline().getByText("₱3.71M to go")).toBeVisible();
		expect(headline().getByText("15 days left")).toBeVisible();
		expect(headline().getByText("On pace: ₱5.1M")).toBeVisible();

		await user.click(period("Month to date"));
		expect(onPeriodChange).toHaveBeenCalledExactlyOnceWith({ scope: "month" });
	});
});

/** a custom range as the read hands it back: no target over it at all */
const CUSTOM: Partial<Performance> = {
	period: { start: "2026-03-01", end: "2026-06-30" },
	total: { api: 1_240_000, cases: 84 },
	target: { monthly: 600_000, months: 0, total: 0, perAgentMonthly: 100_000 },
	bounds: { earliest: "2025-01-06", latest: "2026-09-15" },
};

describe("ProductionScreen, a custom range", () => {
	it("reads the issued figure alone: no target, share, bar or pace", () => {
		mount(CUSTOM, { scope: "custom" });
		expect(screen.queryByRole("region", { name: "Against target" })).toBeNull();
		// the side panel's persistency keeps its own %; the reading is the column the label heads
		const region = within(
			screen.getByRole("region", { name: "Issued sales total" }),
		);
		expect(
			screen.getByRole("region", { name: "Issued sales" }),
		).toBeInTheDocument();
		const card = within(
			region.getByText("Issued sales").closest("div")
				?.parentElement as HTMLElement,
		);
		expect(card.getByText("₱1.24M")).toBeVisible();
		expect(card.queryByText(/target$/)).toBeNull();
		expect(card.queryByText(/%$/)).toBeNull();
		expect(card.queryByText(/to go|days left|On pace/)).toBeNull();
		expect(card.queryByRole("progressbar")).toBeNull();
		expect(paceMarker()).toBeNull();
		expect(card.getByText("84")).toBeVisible();
		expect(card.getByRole("button", { name: "Edit targets" })).toBeVisible();
	});

	it("checks Custom and names the range beside the switch", () => {
		mount(CUSTOM, { scope: "custom" });
		expect(period("Custom")).toBeChecked();
		expect(
			screen.getByRole("button", {
				name: "Change the range, 1 Mar – 30 Jun 2026",
			}),
		).toBeVisible();
	});

	it("names the chart's shaded months for a screen reader on custom alone", () => {
		mount(CUSTOM, { scope: "custom" });
		expect(
			screen.getByText(
				"The shaded months hold the range picked, 1 Mar – 30 Jun 2026.",
			),
		).toBeInTheDocument();
		// the range ends in june; the month the as-of day runs to is nothing it covers
		expect(screen.queryByText(/runs to/)).toBeNull();
	});

	it("names no shaded months on month to date", () => {
		mount();
		expect(screen.queryByText(/shaded months/)).toBeNull();
	});
});

describe("ProductionScreen, the headline", () => {
	it("reads issued sales against the team target, with where pace sits", () => {
		mount();
		expect(headline().getByText("₱176k")).toBeVisible();
		expect(headline().getByText("of ₱600,000 team target")).toBeVisible();
		expect(headline().getByText("29%")).toBeVisible();
		expect(
			headline().getByRole("progressbar", {
				name: "Issued sales against the team target",
			}),
		).toHaveAttribute("aria-valuetext", "29% of the target");
		// the marker is the right edge of the second bar's indicator, run half the month
		expect(paceMarker()?.firstElementChild).toHaveStyle({
			transform: "translateX(-50%)",
		});
		expect(headline().getByText("₱424k to go")).toBeVisible();
		expect(headline().getByText("15 days left")).toBeVisible();
		expect(headline().getByText("On pace: ₱300k")).toBeVisible();
	});

	it("sets the as-of line on the switch row", () => {
		mount();
		const row = screen.getByText("As of 15 Sep 2026.").parentElement;
		expect(
			within(row as HTMLElement).getByRole("radiogroup", { name: "Period" }),
		).toBeInTheDocument();
	});

	it("names no month, which the as-of line already does", () => {
		mount();
		expect(screen.getByText(/^As of/)).toHaveTextContent("As of 15 Sep 2026.");
		expect(
			screen.getByRole("region", { name: "Against target" }),
		).not.toHaveTextContent(/September|2026/);
	});

	it("reads no share and no pace without an as-of day", () => {
		mount({ asOf: null });
		expect(headline().getByText("—")).toBeVisible();
		expect(headline().queryByRole("progressbar")).not.toBeInTheDocument();
		expect(paceMarker()).not.toBeInTheDocument();
		expect(headline().getByText("₱424k to go")).toBeVisible();
		expect(headline().queryByText(/days left|On pace/)).not.toBeInTheDocument();
	});

	it("reads no share, no pace and nothing to go against a ₱0 target", () => {
		mount({ target: { ...performance.target, monthly: 0, total: 0 } });
		expect(headline().getByText("of ₱0 team target")).toBeVisible();
		expect(headline().getByText("—")).toBeVisible();
		expect(paceMarker()).not.toBeInTheDocument();
		expect(
			headline().queryByText(/to go|days left|On pace/),
		).not.toBeInTheDocument();
	});
});

describe("ProductionScreen, the figures strip", () => {
	it("reads cases once, whole", () => {
		mount();
		expect(figureFor("Cases").getByText("12")).toBeVisible();
		expect(screen.queryByText("Issued cases")).not.toBeInTheDocument();
	});

	it("reads both averages", () => {
		mount();
		expect(figureFor("Average case size").getByText("₱14.7k")).toBeVisible();
		expect(
			figureFor("Average API per active agent").getByText("₱22k"),
		).toBeVisible();
	});

	it("reads nothing at all where an average has no divisor", () => {
		mount({ averageApi: null, averageCaseSize: null });
		expect(figureFor("Average case size").getByText("—")).toBeVisible();
		expect(
			figureFor("Average API per active agent").getByText("—"),
		).toBeVisible();
		// the dash is drawn for the eye; a screen reader hears the words
		const average = figureFor("Average case size");
		expect(average.getByText("—")).toHaveAttribute("aria-hidden", "true");
		expect(average.getByText("no reading")).toHaveClass("sr-only");
	});
});

describe("ProductionScreen, the layout", () => {
	it("holds by agent and the column beside it to the page's width on the phone", () => {
		mount();
		const column = screen.getByRole("region", {
			name: "By plan",
		}).parentElement;
		const grid = column?.parentElement;
		expect(screen.getByRole("region", { name: "By agent" }).parentElement).toBe(
			grid,
		);
		// an auto column grows to the list rows' unwrapped width; minmax(0) holds it to the page
		expect(grid).toHaveClass("grid-cols-[minmax(0,1fr)]");
	});
});

describe("ProductionScreen, by plan and by tenure", () => {
	/** the column holding both sections */
	const column = () =>
		screen.getByRole("region", { name: "By plan" })
			.parentElement as HTMLElement;
	const card = () => within(column());
	/** each row's text as read in order: the name, any count, the amount and the share */
	const rowsOf = (group: string) =>
		within(card().getByRole("list", { name: group }))
			.queryAllByRole("listitem")
			.map((row) => row.textContent);

	it("reads each named plan in order with its amount and share, then everything else", () => {
		mount();
		expect(rowsOf("By plan")).toEqual([
			"PRULink Elite Protector 10₱61k35%",
			"PRULink Assurance Account Plus₱39k22%",
			"PRULink Exact Protector 10₱37k21%",
			"PRUHealth Prime₱35k20%",
			"Everything else₱4k2%",
		]);
	});

	it("leaves the everything else row out where nothing fell below the named plans", () => {
		mount({ byPlan: { ...performance.byPlan, rest: null } });
		expect(rowsOf("By plan")).toHaveLength(4);
		expect(card().queryByText("Everything else")).not.toBeInTheDocument();
	});

	it("splits the period's api by tenure, each side with its count of agents", () => {
		mount();
		const items = within(
			card().getByRole("list", { name: "By tenure" }),
		).getAllByRole("listitem");
		const [rookies, everyone] = items as [HTMLElement, HTMLElement];
		expect(within(rookies).getByText("Rookies")).toBeVisible();
		expect(within(rookies).getByText("3")).toHaveTextContent(/^3 agents$/);
		expect(within(rookies).getByText("₱13.2k")).toBeVisible();
		expect(within(rookies).getByText("8%")).toBeVisible();
		expect(within(everyone).getByText("Everyone else")).toBeVisible();
		expect(within(everyone).getByText("9")).toHaveTextContent(/^9 agents$/);
		expect(within(everyone).getByText("₱163k")).toBeVisible();
		expect(within(everyone).getByText("93%")).toBeVisible();
		expect(card().queryByText(/within 6 months/)).toBeNull();
	});

	it("says agent for a side of one", () => {
		mount({ rookies: { agents: 1, api: 13_200 } });
		const [first] = within(
			card().getByRole("list", { name: "By tenure" }),
		).getAllByRole("listitem");
		const row = first as HTMLElement;
		expect(within(row).getByText("Rookies")).toBeVisible();
		expect(within(row).getByText("1")).toHaveTextContent(/^1 agent$/);
		expect(within(row).getByText("₱13.2k")).toBeVisible();
		expect(within(row).getByText("8%")).toBeVisible();
	});

	it("leaves both stacked bars to the rows, hidden from assistive tech", () => {
		mount();
		expect(card().queryAllByRole("progressbar")).toEqual([]);
		expect(
			card().getAllByRole("progressbar", { hidden: true }).length,
		).toBeGreaterThan(0);
	});

	it("draws a plan a reversal netted below ₱0 as nothing, the rest within the bar", () => {
		mount({
			total: { api: 88_000, cases: 5 },
			byPlan: {
				plans: [
					{ napCode: "EP10", label: "PRULink Elite Protector 10", api: 61_000 },
					{ napCode: "PHP", label: "PRUHealth Prime", api: 37_000 },
					{
						napCode: "AAP",
						label: "PRULink Assurance Account Plus",
						api: -10_000,
					},
				],
				rest: null,
			},
		});
		// the row still reads the real amount
		expect(rowsOf("By plan")[2]).toMatch(
			/^PRULink Assurance Account Plus-₱10k/,
		);
		const planBar = card().getByRole("list", { name: "By plan" })
			.previousElementSibling as HTMLElement;
		// drawn bottom layer first, so the first plan is the last layer, on top
		const runs = [
			...planBar.querySelectorAll("[data-slot=progress-indicator]"),
		].map((indicator) => (indicator as HTMLElement).style.transform);
		expect(runs).toEqual([
			"translateX(-0%)",
			"translateX(-0%)",
			`translateX(-${100 - (61_000 / 98_000) * 100}%)`,
		]);
	});

	it("says no plan sold on a period with no sales, and keeps the tenure rows at ₱0", () => {
		mount({
			total: { api: 0, cases: 0 },
			byPlan: { plans: [], rest: null },
			rookies: { agents: 3, api: 0 },
			everyoneElse: { agents: 9, api: 0 },
		});
		expect(card().getByText("No issued sales in this period.")).toBeVisible();
		expect(card().queryByRole("list", { name: "By plan" })).toBeNull();
		const [rookiesRow, everyoneRow] = within(
			card().getByRole("list", { name: "By tenure" }),
		).getAllByRole("listitem") as [HTMLElement, HTMLElement];
		expect(within(rookiesRow).getByText("Rookies")).toBeVisible();
		expect(within(rookiesRow).getByText("3")).toHaveTextContent(/^3 agents$/);
		expect(within(rookiesRow).getByText("₱0")).toBeVisible();
		expect(within(rookiesRow).getByText("0%")).toBeVisible();
		expect(within(everyoneRow).getByText("Everyone else")).toBeVisible();
		expect(within(everyoneRow).getByText("9")).toHaveTextContent(/^9 agents$/);
		expect(within(everyoneRow).getByText("₱0")).toBeVisible();
		expect(within(everyoneRow).getByText("0%")).toBeVisible();
		const bars = card().getAllByRole("progressbar", { hidden: true });
		// no plan track at all; the tenure bar keeps both layers, run nowhere
		expect(bars).toHaveLength(2);
		for (const bar of bars) {
			expect(bar.firstElementChild).toHaveStyle({
				transform: "translateX(-100%)",
			});
		}
	});

	it("sets the as-of line on the switch row", () => {
		mount();
		const row = screen.getByText("As of 15 Sep 2026.").parentElement;
		expect(
			within(row as HTMLElement).getByRole("radiogroup", { name: "Period" }),
		).toBeInTheDocument();
	});

	it("names no month, which the as-of line already does", () => {
		mount();
		expect(column()).not.toHaveTextContent(/September|2026/);
	});

	it("stacks by plan over by tenure, each its own section under its own heading", () => {
		mount();
		const [plan, tenure] = card().getAllByRole("region");
		expect(plan).toHaveAccessibleName("By plan");
		expect(tenure).toHaveAccessibleName("By tenure");
		expect(
			card()
				.getAllByRole("heading")
				.map((h) => h.tagName),
		).toEqual(["H2", "H2"]);
	});
});

describe("ProductionScreen, the side panel", () => {
	it("says the twelve-month count runs over twelve months", () => {
		mount();
		const active = figureFor("Active agents");
		expect(active.getByText("8")).toBeVisible();
		expect(active.getByText("₱36,000+ issued, last 12 months")).toBeVisible();
	});

	it("names the month a partial count really starts at", () => {
		mount({
			activeAgents: { ...performance.activeAgents, coveredFrom: "2026-01" },
		});
		expect(
			figureFor("Active agents").getByText("₱36,000+ issued, since January"),
		).toBeVisible();
	});

	it("falls back to the window where no pull covers anything", () => {
		mount({
			activeAgents: { ...performance.activeAgents, coveredFrom: null },
		});
		expect(
			figureFor("Active agents").getByText("₱36,000+ issued, last 12 months"),
		).toBeVisible();
	});

	it("reads the unit's persistency off the month it was entered for, as a plain rate", () => {
		mount();
		const card = figureFor("Persistency, August");
		expect(card.getByText("86%")).toBeVisible();
		expect(card.queryByText(/mark/)).not.toBeInTheDocument();
		expect(card.getByText("2 agents not entered")).toBeVisible();
		expect(card.getByText("From Pru")).toBeVisible();
	});

	it("passes no judgement on a low rate either", () => {
		mount({ persistency: { month: "2026-08", rate: 79.4, notEntered: 0 } });
		const card = figureFor("Persistency, August");
		expect(card.getByText("79%")).toBeVisible();
		expect(card.queryByText(/mark/)).not.toBeInTheDocument();
		expect(card.getByText("From Pru")).toBeVisible();
	});

	it("says not entered where no month carries an entry", () => {
		mount({ persistency: null });
		const card = figureFor("Persistency");
		expect(card.getByText("—")).toHaveAttribute("aria-hidden", "true");
		expect(card.getByText("no reading")).toHaveClass("sr-only");
		expect(card.getByText("Not entered")).toBeVisible();
		expect(card.getByText("From Pru")).toBeVisible();
	});
});

describe("ProductionScreen, the chart", () => {
	/**
	 * jsdom lays nothing out, so recharts measures its container at nothing and draws nothing. it
	 * reads that size once on mount and then only from a resize observer, which jsdom has none of
	 */
	beforeEach(() => {
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			width: 960,
			height: 240,
		} as DOMRect);
	});
	afterEach(() => vi.restoreAllMocks());

	it("breaks the line over a month no pull covered rather than drawing a zero", () => {
		mount();
		const drawn = curveFor("api")?.getAttribute("d") ?? "";
		// two runs of covered months, so the line is drawn twice rather than bridged or floored
		expect(drawn.match(/M/g)).toHaveLength(2);
		expect(curveFor("lastYear")?.getAttribute("d")).toBeTruthy();
	});

	it("names the chart by its heading and keeps its drawing out of the tab order", () => {
		mount();
		const region = screen.getByRole("region", {
			name: "Issued sales by month",
		});
		const stops = [
			...region.querySelectorAll<HTMLElement>("[tabindex]"),
		].filter((element) => element.tabIndex >= 0);
		expect(stops).toEqual([]);
	});

	it("reads each month's figures as a list, no data where a month has none", () => {
		mount();
		const months = within(
			screen.getByRole("region", { name: "Issued sales by month" }),
		).getAllByRole("listitem");
		expect(months).toHaveLength(12);
		expect(months[3]).toHaveTextContent(
			"April: this year No data, last year No data",
		);
		expect(months[8]).toHaveTextContent(
			`September: this year ${wholePesoLabel(176_000)}, last year ${wholePesoLabel(150_000)}`,
		);
	});

	it("builds its footnote from the as-of day and the span last year covers", () => {
		mount();
		expect(
			screen.getByText(
				"September runs to 15 Sep. Last year starts at September 2025.",
			),
		).toBeVisible();
	});

	it("says neither where no pull covers the period and last year is empty", () => {
		mount({
			asOf: null,
			chart: chart.map((month) => ({ ...month, lastYear: null })),
		});
		expect(screen.queryByText(/runs to/)).not.toBeInTheDocument();
		expect(screen.queryByText(/Last year starts/)).not.toBeInTheDocument();
	});
});

describe("ProductionScreen, editing the targets", () => {
	it("opens the dialog on the targets in force and closes it on a save", async () => {
		const user = userEvent.setup();
		const { onSaveTargets } = mount();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Edit targets" }));
		const dialog = screen.getByRole("dialog", { name: "Edit targets" });
		expect(within(dialog).getByLabelText("Team monthly target")).toHaveValue(
			"600000",
		);

		await user.clear(within(dialog).getByLabelText("Team monthly target"));
		await user.type(
			within(dialog).getByLabelText("Team monthly target"),
			"750000",
		);
		await user.click(screen.getByRole("button", { name: "Save targets" }));

		expect(onSaveTargets).toHaveBeenCalledExactlyOnceWith({
			teamMonthly: 750_000,
			perAgentMonthly: 100_000,
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("hands focus back to the Edit targets button when the dialog closes", async () => {
		const user = userEvent.setup();
		mount();
		const edit = screen.getByRole("button", { name: "Edit targets" });
		await user.click(edit);
		expect(screen.getByRole("dialog", { name: "Edit targets" })).toBeVisible();

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(edit).toHaveFocus();
	});
});

const filterSlot = () =>
	screen.getByRole("button", { name: "Agent filter" }).parentElement;

describe("ProductionScreen, the agent filter", () => {
	it("draws a passed filter in the period switch's row, just ahead of the switch", () => {
		mount({}, { filter: <button type="button">Agent filter</button> });
		expect(filterSlot()?.nextElementSibling).toContainElement(
			screen.getByRole("radiogroup"),
		);
	});

	it("leaves the switch just ahead of the as-of when none is passed", () => {
		mount();
		expect(screen.getByText(/^As of/).previousElementSibling).toContainElement(
			screen.getByRole("radiogroup"),
		);
	});
});
