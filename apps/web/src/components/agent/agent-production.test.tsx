// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSales } from "@/carrier/agent-sales.server";
import type { Promotion } from "@/carrier/promotion.server";
import type {
	Leaderboard,
	ProductionBoardRow,
} from "@/rank/leaderboard.server";
import type { CrownPlace } from "@/rank/places";
import type { WhereYouRank } from "@/rank/where-you-rank.server";
import { AgentProduction, type AgentProductionProps } from "./agent-production";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
}));

// invented seats and figures: no carrier export is ever a fixture
const NAMES = [
	"Alex Sandoval",
	"Renato Lazaro",
	"Teresita Fajardo",
	"Divina Grace Espino",
	"Mia Tan",
	"Karina Villamor",
	"Enrico Bacani",
	"Lorna Dizon",
	"Paolo Reyes",
	"Joy Manalo",
];

/**
 * the board as the server hands it down, best first with every figure apart; `viewerAt` is the
 * viewer's place, null where the viewer holds no row
 */
function boardOf(viewerAt: number | null, level = false): Leaderboard {
	const production: ProductionBoardRow[] = NAMES.map((name, index) => {
		const api = level ? 0 : (NAMES.length - index) * 10_000;
		return {
			id: `s${index + 1}`,
			name,
			place: level ? 1 : index + 1,
			sharedPlace: level,
			crown: level || index >= 3 ? null : ((index + 1) as CrownPlace),
			isViewer: viewerAt === index + 1,
			isUnitManager: index === 0,
			api,
			cases: level ? 0 : 1,
		};
	});
	const api = production.reduce((sum, row) => sum + row.api, 0);
	return {
		period: { start: "2026-09-01", end: "2026-09-18" },
		asOf: "2026-09-18",
		bounds: null,
		production,
		total: { api, cases: level ? 0 : NAMES.length },
	};
}

const SALES: AgentSales = {
	period: { start: "2026-09-01", end: "2026-09-18" },
	api: 90_373,
	cases: 2,
	averageCaseSize: 45_186.5,
	target: 100_000,
	perAgentMonthly: 100_000,
	byPlan: {
		plans: [
			{ napCode: "PAA", label: "PRULINK ASSURANCE ACCOUNT PLUS", api: 90_373 },
		],
		rest: null,
	},
	chart: Array.from({ length: 12 }, (_, index) => ({
		month: `2026-${String(index + 1).padStart(2, "0")}`,
		api: index < 8 ? 0 : index === 8 ? 90_373 : null,
		lastYear: 0,
		target: 100_000,
	})),
	asOf: "2026-09-18",
};

const RANGE = { start: "2026-03-01", end: "2026-06-30" };
const BOUNDS = { earliest: "2025-01-06", latest: "2026-09-18" };

/** a custom range as the reads hand it back: no target over it at all */
const mountCustom = () =>
	mount({
		scope: "custom",
		sales: { ...SALES, period: RANGE, target: 0 },
		leaderboard: { ...boardOf(1), period: RANGE, bounds: BOUNDS },
	});

const PROMOTION: Promotion = {
	agentCode: "0012345",
	window: { start: "2025-10-01", end: "2026-09-18" },
	subteamProduction: { value: 90_373, gate: 2_000_000, met: false },
	personalProduction: { value: 90_373, gate: 750_000, met: false },
	activeAgents: { value: 0, gate: 3, met: false },
	persistency: { rate: null, month: null, gate: 80, met: false },
	met: 0,
	coveredFrom: "2025-09",
};

const RANK: WhereYouRank = {
	period: { start: "2026-09-01", end: "2026-09-18" },
	fieldSize: 12,
	production: {
		place: 1,
		behind: null,
		behindPlace: null,
		api: 90_373,
		cases: 2,
	},
	crown: null,
	asOf: "2026-09-18",
};

// the chart names its lines this year and last against manila's year today
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 8, 23));
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function mount(over: Partial<AgentProductionProps> = {}) {
	const onPeriodChange = vi.fn();
	render(
		<AgentProduction
			leaderboard={boardOf(1)}
			leadsTeam={false}
			onPeriodChange={onPeriodChange}
			promotion={PROMOTION}
			rank={RANK}
			sales={SALES}
			scope="month"
			unitName="North Unit"
			{...over}
		/>,
	);
	return { onPeriodChange };
}

const table = () => screen.getByRole("table", { name: "North Unit" });
const body = () => within(table()).getAllByRole("rowgroup")[1] as HTMLElement;
/** each body row as the words it reads, an agent's by their name */
const bodyRows = () =>
	within(body())
		.getAllByRole("row")
		.map((row) => {
			const header = within(row).queryByRole("rowheader");
			return header === null
				? (row.textContent ?? "").replace("Show all", "").trim()
				: (NAMES.find((name) => header.textContent?.includes(name)) ?? "");
		});
const headline = () =>
	within(screen.getByRole("region", { name: "Against target" }));
const rankCell = () => {
	const cell = headline().getByText("Rank").closest("div");
	if (cell === null) throw new Error("no rank cell");
	return within(cell);
};

describe("AgentProduction", () => {
	it("names the page for a screen reader and prints no visible Production heading", () => {
		mount();
		expect(
			screen.getByRole("heading", { level: 1, name: "Production" }),
		).toHaveClass("sr-only");
		expect(screen.getAllByRole("heading", { name: "Production" })).toHaveLength(
			1,
		);
	});

	it("sets the as-of line on the switch row", () => {
		mount();
		const row = screen.getByText("As of 18 Sep 2026.").parentElement;
		expect(
			within(row as HTMLElement).getByRole("radiogroup", { name: "Period" }),
		).toBeInTheDocument();
	});

	it("reports a switch press back", async () => {
		const { onPeriodChange } = mount();
		await userEvent.click(screen.getByRole("radio", { name: "Year to date" }));
		expect(onPeriodChange).toHaveBeenCalledWith({ scope: "year" });
	});

	describe("headline", () => {
		it("reads issued sales against the agent's own target, with where pace sits", () => {
			mount();
			expect(headline().getByText("₱90.4k")).toBeInTheDocument();
			expect(headline().getByText("of ₱100,000 target")).toBeInTheDocument();
			expect(headline().getByText("90%")).toBeInTheDocument();
			expect(
				headline().getByRole("progressbar", {
					name: "Issued sales against your target",
				}),
			).toBeInTheDocument();
			expect(headline().getByText("₱9.63k to go")).toBeInTheDocument();
			expect(headline().getByText("12 days left")).toBeInTheDocument();
			expect(headline().getByText("On pace: ₱60k")).toBeInTheDocument();
		});

		it("reads year to date against the summed target", () => {
			mount({
				scope: "year",
				sales: {
					...SALES,
					period: { start: "2026-01-01", end: "2026-09-18" },
					api: 450_000,
					target: 900_000,
				},
			});
			expect(headline().getByText("of ₱900,000 target")).toBeInTheDocument();
			expect(headline().getByText("50%")).toBeInTheDocument();
			expect(headline().getByText(/^On pace: /)).toBeInTheDocument();
		});

		it("reads no share and no pace without an as-of day", () => {
			mount({ sales: { ...SALES, asOf: null } });
			expect(headline().getByText("no reading")).toBeInTheDocument();
			expect(headline().queryByText(/%$/)).toBeNull();
			expect(headline().queryByText(/days? left/)).toBeNull();
			expect(headline().queryByText(/On pace/)).toBeNull();
			expect(document.querySelector("[data-pace]")).toBeNull();
		});

		it("reads no share and no pace against a ₱0 target", () => {
			mount({ sales: { ...SALES, target: 0 } });
			expect(headline().getByText("of ₱0 target")).toBeInTheDocument();
			expect(headline().getByText("no reading")).toBeInTheDocument();
			expect(headline().queryByText(/days? left/)).toBeNull();
			expect(document.querySelector("[data-pace]")).toBeNull();
		});

		it("reads the issued figure alone on a custom range: no target, share, bar or pace", () => {
			mountCustom();
			expect(
				screen.queryByRole("region", { name: "Against target" }),
			).toBeNull();
			const card = within(screen.getByRole("region", { name: "Issued sales" }));
			expect(card.getByText("₱90.4k")).toBeInTheDocument();
			expect(card.queryByText(/target/)).toBeNull();
			expect(card.queryByText(/%$/)).toBeNull();
			expect(card.queryByText(/to go|days? left|On pace/)).toBeNull();
			expect(card.queryByRole("progressbar")).toBeNull();
			expect(document.querySelector("[data-pace]")).toBeNull();
			expect(card.getByText("Cases")).toBeInTheDocument();
			expect(card.getByText("Rank")).toBeInTheDocument();
		});

		it("reads a seat with no agent code as no reading", () => {
			mount({ sales: null, rank: null, promotion: null });
			expect(headline().queryByText(/target/)).toBeNull();
			expect(headline().getAllByText("no reading").length).toBeGreaterThan(0);
		});

		it("reads cases and the average case size", () => {
			mount();
			expect(headline().getByText("Cases").nextSibling).toHaveTextContent("2");
			expect(headline().getByText("₱45.2k")).toBeInTheDocument();
		});

		it("reads no average case size where nothing was credited", () => {
			mount({ sales: { ...SALES, api: 0, cases: 0, averageCaseSize: null } });
			const average = headline()
				.getByText("Average case size")
				.closest("div") as HTMLElement;
			expect(within(average).getByText("—")).toBeInTheDocument();
		});

		it("gives the period's place against the field", () => {
			mount();
			expect(rankCell().getByText("1st")).toBeInTheDocument();
			expect(rankCell().getByText("on issued sales")).toHaveClass(
				"max-sm:sr-only",
			);
			expect(rankCell().getByText("1st").closest("dd")).toHaveTextContent(
				"1st of 12 on issued sales",
			);
			expect(rankCell().queryByText(/behind/)).toBeNull();
		});

		it("reads a place the board shares as tied", () => {
			mount({ leaderboard: boardOf(1, true) });
			expect(rankCell().getByText("1st, tied")).toBeInTheDocument();
		});

		it("names the distance to the place above, and the twelve-month crown", () => {
			mount({
				rank: {
					...RANK,
					production: {
						place: 4,
						behind: 3700,
						behindPlace: 2,
						api: 20_000,
						cases: 1,
					},
					crown: 2,
				},
			});
			expect(rankCell().getByText("4th")).toBeInTheDocument();
			expect(rankCell().getByText("₱3,700 behind 2nd")).toBeInTheDocument();
			expect(
				rankCell().getByText("2nd over the last 12 months"),
			).toBeInTheDocument();
		});
	});

	describe("board", () => {
		it("heads and names the table by the unit", () => {
			mount();
			expect(
				screen.getByRole("heading", { level: 2, name: "North Unit" }),
			).toBeInTheDocument();
			expect(table()).toBeInTheDocument();
		});

		it("keeps the top three with the viewer first, and folds the rest into one row", () => {
			mount({ leaderboard: boardOf(1) });
			expect(bodyRows()).toEqual([
				"Alex Sandoval",
				"Renato Lazaro",
				"Teresita Fajardo",
				"7 more agents",
			]);
		});

		it("shows the viewer fourth under the top three", () => {
			mount({ leaderboard: boardOf(4) });
			expect(bodyRows()).toEqual([
				"Alex Sandoval",
				"Renato Lazaro",
				"Teresita Fajardo",
				"Divina Grace Espino",
				"6 more agents",
			]);
		});

		it("folds the rows either side of a viewer seventh", () => {
			mount({ leaderboard: boardOf(7) });
			expect(bodyRows()).toEqual([
				"Alex Sandoval",
				"Renato Lazaro",
				"Teresita Fajardo",
				"3 more agents",
				"Enrico Bacani",
				"3 more agents",
			]);
			expect(
				within(body()).getAllByRole("button", { name: "Show all" }),
			).toHaveLength(2);
		});

		it("keeps every bronze of a tie for 3rd above the folded rows", () => {
			const board = boardOf(1);
			const tied = board.production.map((row, index) =>
				index === 2 || index === 3
					? { ...row, place: 3, sharedPlace: true, crown: 3 as CrownPlace }
					: row,
			);
			mount({ leaderboard: { ...board, production: tied } });
			expect(bodyRows()).toEqual([
				"Alex Sandoval",
				"Renato Lazaro",
				"Teresita Fajardo",
				"Divina Grace Espino",
				"6 more agents",
			]);
			expect(table().querySelectorAll("svg.lucide-crown")).toHaveLength(4);
		});

		/** the header cells a viewport draws: below md the Cases column is display:none */
		const drawnColumns = (wide: boolean) =>
			within(table())
				.getAllByRole("columnheader")
				.filter((cell) => wide || !cell.classList.contains("max-md:hidden"))
				.length;
		const gapCell = () =>
			within(body()).getByText("7 more agents").closest("td");

		// jsdom lays out no table, so the rule is read off the markup: a span past the columns drawn
		// is a phantom column table-fixed hands width to
		it("spans the hidden-agents row over the phone's columns alone", () => {
			mount();
			expect(drawnColumns(false)).toBe(2);
			expect(gapCell()).toHaveAttribute("colspan", String(drawnColumns(false)));
		});

		it("spans the hidden-agents row over every column from md", () => {
			vi.spyOn(window, "matchMedia").mockImplementation(
				(query) =>
					({
						matches: true,
						media: query,
						onchange: null,
						addEventListener() {},
						removeEventListener() {},
						addListener() {},
						removeListener() {},
						dispatchEvent: () => false,
					}) satisfies MediaQueryList,
			);
			mount();
			expect(gapCell()).toHaveAttribute("colspan", String(drawnColumns(true)));
			expect(drawnColumns(true)).toBe(3);
		});

		it("keeps the top three where the viewer holds no row", () => {
			mount({ leaderboard: boardOf(null) });
			expect(bodyRows()).toEqual([
				"Alex Sandoval",
				"Renato Lazaro",
				"Teresita Fajardo",
				"7 more agents",
			]);
		});

		it.each([0, 1])(
			"opens the whole board from either Show all (%i)",
			async (which) => {
				mount({ leaderboard: boardOf(7) });
				const buttons = within(body()).getAllByRole("button", {
					name: "Show all",
				});
				expect(buttons[which]).toHaveAttribute("aria-expanded", "false");
				await userEvent.click(buttons[which] as HTMLElement);
				expect(bodyRows()).toEqual(NAMES);
				expect(within(body()).queryByRole("button")).toBeNull();
			},
		);

		it("lands focus on the first row the press opened", async () => {
			mount({ leaderboard: boardOf(7) });
			const [, second] = within(body()).getAllByRole("button", {
				name: "Show all",
			});
			await userEvent.click(second as HTMLElement);
			expect(document.activeElement).toHaveTextContent("Lorna Dizon");
		});

		it("marks the viewer and the unit manager, and crowns the top three", () => {
			mount({ leaderboard: boardOf(7) });
			const viewer = screen.getByRole("rowheader", { name: /Enrico Bacani/ });
			expect(within(viewer).getByText("You")).toBeInTheDocument();
			expect(within(viewer).getByText("7th")).toHaveClass("sr-only");
			const manager = screen.getByRole("rowheader", { name: /Alex Sandoval/ });
			expect(within(manager).getByText("Unit manager")).toBeInTheDocument();
			expect(table().querySelectorAll("svg.lucide-crown")).toHaveLength(3);
		});

		it("totals the unit in the footer and reads each row's share of it", () => {
			mount();
			const footer = within(table()).getAllByRole("rowgroup")[2] as HTMLElement;
			// 100k + 90k + … + 10k
			expect(within(footer).getByText("₱550,000")).toBeInTheDocument();
			expect(within(footer).getByText("10 cases")).toBeInTheDocument();
			const first = screen.getByRole("row", { name: /Alex Sandoval/ });
			// 100,000 of 550,000
			expect(within(first).getByText("18%")).toBeInTheDocument();
			expect(within(first).getByText("1 case")).toBeInTheDocument();
		});

		it.each([
			["month", "this month"],
			["year", "this year"],
		] as const)(
			"captions a level %s board and crowns nobody",
			(scope, words) => {
				mount({ scope, leaderboard: boardOf(1, true) });
				expect(
					screen.getByText(
						`Nothing has been issued ${words} yet, so the whole unit is level and no crown is given.`,
					),
				).toBeInTheDocument();
				expect(table().querySelectorAll("svg.lucide-crown")).toHaveLength(0);
				// nothing over nothing is no share at all
				expect(within(table()).queryByText(/%$/)).toBeNull();
			},
		);

		it("captions a level custom range and crowns nobody", () => {
			mount({ scope: "custom", leaderboard: boardOf(1, true) });
			expect(
				screen.getByText(
					"Nothing was issued in this range, so the whole unit is level and no crown is given.",
				),
			).toBeInTheDocument();
			expect(table().querySelectorAll("svg.lucide-crown")).toHaveLength(0);
		});

		it("prints no caption on a board with a crown", () => {
			mount();
			expect(screen.queryByText(/whole unit is level/)).toBeNull();
		});
	});

	it("reads where the agent's own sales came from, by plan alone", () => {
		mount();
		const card = within(screen.getByRole("region", { name: "By plan" }));
		expect(card.getByRole("list", { name: "By plan" })).toHaveTextContent(
			"PRULINK ASSURANCE ACCOUNT PLUS₱90.4k100%",
		);
		expect(card.queryByText("By tenure")).toBeNull();
	});

	it("says no plan sold where nothing was issued, over no empty track", () => {
		mount({
			sales: { ...SALES, api: 0, cases: 0, byPlan: { plans: [], rest: null } },
		});
		const card = within(screen.getByRole("region", { name: "By plan" }));
		expect(card.getByText("No issued sales in this period.")).toBeVisible();
		expect(card.queryAllByRole("progressbar", { hidden: true })).toEqual([]);
	});

	it("checks Custom and names the range in force beside the switch", () => {
		mountCustom();
		expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
		expect(
			screen.getByRole("button", {
				name: "Change the range, 1 Mar – 30 Jun 2026",
			}),
		).toBeInTheDocument();
	});

	it("names the chart's shaded months for a screen reader on custom alone", () => {
		mountCustom();
		expect(
			screen.getByText(
				"The shaded months hold the range picked, 1 Mar – 30 Jun 2026.",
			),
		).toBeInTheDocument();
	});

	it("names no shaded months on month to date", () => {
		mount();
		expect(screen.queryByText(/shaded months/)).toBeNull();
	});

	it("names the chart as the agent's own, with no footnote", () => {
		mount();
		const chart = within(
			screen.getByRole("region", { name: "Your issued sales by month" }),
		);
		expect(chart.getByText("Target ₱100k")).toBeInTheDocument();
		expect(
			chart.getByText(/^September: this year ₱90,373/),
		).toBeInTheDocument();
		expect(screen.queryByText(/runs to/)).toBeNull();
		expect(screen.queryByText(/Last year starts/)).toBeNull();
	});

	it("carries none of the cut copy", () => {
		mount({ leaderboard: boardOf(7) });
		for (const cut of [
			/of 4 met/,
			/Own plus full downline/,
			/Jump to your row/,
			/Production moves weekly/,
			/Crowns mark/,
		])
			expect(screen.queryByText(cut)).toBeNull();
	});
});

const filterSlot = () =>
	screen.getByRole("button", { name: "Agent filter" }).parentElement;

describe("AgentProduction, the um's agent filter", () => {
	it("draws a passed filter in the period switch's row, just ahead of the switch", () => {
		mount({ filter: <button type="button">Agent filter</button> });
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

describe("AgentProduction, promotion line", () => {
	it("says whose decision promotion is, under the agent's own gates", () => {
		mount();
		expect(
			screen.getByText(
				"Promotion is Pru's decision. These four are information only.",
			),
		).toBeVisible();
	});
});
