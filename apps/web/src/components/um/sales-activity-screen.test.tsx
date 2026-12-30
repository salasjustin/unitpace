// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NOTHING_LOGGED } from "@/home/sales-funnel";
import {
	SalesActivityScreen,
	type SalesActivityScreenProps,
} from "./sales-activity-screen";

type Sales = SalesActivityScreenProps["sales"];

/** a span with nobody on it, where a test reads nothing off the agent table */
const noActivity = (start: string, end: string): Sales["activity"] => ({
	span: { start, end },
	rows: [],
	unit: NOTHING_LOGGED,
});

const clients: Sales["clients"] = {
	warmth: [
		{ warmth: "warm", clients: 88, closed: 16, closeRate: (16 / 88) * 100 },
		{ warmth: "cold", clients: 210, closed: 13, closeRate: (13 / 210) * 100 },
	],
	noWarmth: 3,
	occupations: [
		{ occupation: "Teacher", clients: 88, closed: 12 },
		{ occupation: "Business owner", clients: 74, closed: 14 },
		{ occupation: null, clients: 19, closed: 1 },
	],
};

const sales: Sales = {
	activity: noActivity("2025-11-03", "2026-09-16"),
	funnel: [
		{ step: "approached", count: 412, conversionPercent: null },
		{ step: "presented", count: 118, conversionPercent: (118 / 412) * 100 },
		{ step: "closed", count: 76, conversionPercent: (76 / 118) * 100 },
		{ step: "submitted", count: 12, conversionPercent: (12 / 76) * 100 },
		{ step: "issued", count: 8, conversionPercent: (8 / 12) * 100 },
	],
	clients,
	bounds: null,
};

/** a unit whose first day this is: every list empty and every nullable figure missing at once */
const brandNew: Sales = {
	activity: noActivity("2026-09-01", "2026-09-01"),
	funnel: [
		{ step: "approached", count: 0, conversionPercent: null },
		{ step: "presented", count: 0, conversionPercent: null },
		{ step: "closed", count: 0, conversionPercent: null },
		{ step: "submitted", count: 0, conversionPercent: null },
		{ step: "issued", count: 0, conversionPercent: null },
	],
	clients: {
		warmth: [
			{ warmth: "warm", clients: 0, closed: 0, closeRate: null },
			{ warmth: "cold", clients: 0, closed: 0, closeRate: null },
		],
		noWarmth: 0,
		occupations: [],
	},
	bounds: null,
};

function mount(
	over: Partial<Sales> = {},
	screenProps: Partial<SalesActivityScreenProps> = {},
) {
	const props: SalesActivityScreenProps = {
		sales: { ...sales, ...over },
		...screenProps,
	};
	render(<SalesActivityScreen {...props} />);
	return props;
}

const card = (name: string) => screen.getByRole("region", { name });
const inCard = (name: string) => within(card(name));

describe("SalesActivityScreen, the heading", () => {
	it("draws no page heading of its own, which the Activities layout owns", () => {
		mount();
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
	});

	it("draws no Activity heading over the funnel, which the tab already names", () => {
		mount();
		expect(screen.queryByRole("heading", { name: "Activity" })).toBeNull();
		expect(screen.getByRole("heading", { name: "Sales funnel" })).toHaveClass(
			"sr-only",
		);
		expect(
			inCard("Sales funnel").getByText("3 Nov 2025 – 16 Sep"),
		).toBeVisible();
		expect(inCard("Sales funnel").getByText("all agents")).toBeVisible();
	});
});
describe("SalesActivityScreen, the period", () => {
	it("draws no picker of its own, which the Activities layout owns", () => {
		mount();
		expect(screen.queryByRole("combobox")).toBeNull();
	});
});

describe("SalesActivityScreen, the sales funnel", () => {
	it("prints five steps in order, with no appointment and no referral", () => {
		mount();
		const funnel = inCard("Sales funnel");

		expect(funnel.getByText("3 Nov 2025 – 16 Sep")).toBeVisible();
		expect(funnel.getByText("all agents")).toBeVisible();
		for (const [label, count] of [
			["Approached", "412"],
			["Presented", "118"],
			["Closed", "76"],
			["Submitted", "12"],
			["Issued", "8"],
		] as const) {
			expect(funnel.getByText(label)).toBeVisible();
			expect(funnel.getByText(count)).toBeVisible();
		}
		expect(funnel.queryByText(/Appointment|Presentation|Referral/)).toBeNull();
	});

	it("reads each hop against the step above it, and the first as one bucket", () => {
		mount();
		const funnel = inCard("Sales funnel");
		expect(funnel.getByText("one bucket: selling or hiring")).toBeVisible();
		expect(funnel.getByText("29% of approached")).toBeVisible();
		expect(funnel.getByText("64% of presented")).toBeVisible();
		expect(funnel.getByText("16% of closed")).toBeVisible();
		expect(funnel.getByText("67% of submitted, from the import")).toBeVisible();
	});

	it("marks no weakest hop, which issued would hold for good", () => {
		mount();
		expect(inCard("Sales funnel").queryByText(/lowest step/)).toBeNull();
	});

	it("tells a hop off a step that counted nothing from one that converted none of it", () => {
		mount({
			funnel: [
				{ step: "approached", count: 0, conversionPercent: null },
				{ step: "presented", count: 0, conversionPercent: null },
				{ step: "closed", count: 4, conversionPercent: null },
				{ step: "submitted", count: 0, conversionPercent: 0 },
				{ step: "issued", count: 0, conversionPercent: null },
			],
		});
		const funnel = inCard("Sales funnel");
		expect(funnel.queryByText(/of approached/)).toBeNull();
		expect(funnel.queryByText(/of presented/)).toBeNull();
		expect(funnel.getByText("0% of closed")).toBeVisible();
		expect(funnel.getByText("from the import")).toBeVisible();
	});
});

describe("SalesActivityScreen, what the clients came in as", () => {
	it("reads both warmths and how many arrived as neither", () => {
		mount();
		expect(card("Cold or warm").textContent).toBe(
			"Warm18%Cold6%3 not recorded",
		);
		expect(
			screen.getByText("How many clients in the funnel closed"),
		).toBeVisible();
	});

	it("reads no rate where nobody arrived that way, and leaves the line out where everyone was recorded", () => {
		mount({
			clients: {
				...clients,
				noWarmth: 0,
				warmth: [
					{ warmth: "warm", clients: 0, closed: 0, closeRate: null },
					clients.warmth[1] as (typeof clients.warmth)[number],
				],
			},
		});
		const warmth = inCard("Cold or warm");
		expect(warmth.getByText("no reading")).toHaveClass("sr-only");
		expect(warmth.getByText("—")).toHaveAttribute("aria-hidden", "true");
		expect(warmth.queryByText(/not recorded/)).toBeNull();
	});

	it("ranks the occupations and names the one the agent skipped", () => {
		mount();
		expect(
			within(screen.getByRole("table", { name: "Clients by occupation" }))
				.getAllByRole("row")
				.map((r) => r.textContent),
		).toEqual([
			"OccupationIn the funnelClosed",
			"Teacher8812",
			"Business owner7414",
			"Not recorded191",
		]);
	});

	it("shows nothing off the client record but counts and words", () => {
		mount();
		// the read selects a warmth, an occupation and a reached-closed flag and no column that
		// reaches the person behind them; an alias on either card would be text neither card wrote
		expect(card("By occupation").textContent).toBe(
			"OccupationIn the funnelClosedTeacher8812Business owner7414Not recorded191",
		);
		expect(card("Cold or warm").textContent).toBe(
			"Warm18%Cold6%3 not recorded",
		);
	});

	it("says so where no client has reached the funnel", () => {
		mount({ clients: brandNew.clients });
		expect(
			inCard("By occupation").getByText("No clients in the funnel yet."),
		).toBeVisible();
		expect(
			screen.queryByRole("table", { name: "Clients by occupation" }),
		).toBeNull();
		expect(card("Cold or warm").textContent).toBe(
			"Warm—no readingCold—no reading",
		);
	});
});

describe("SalesActivityScreen, the tab's sections", () => {
	it("reads the funnel, then the agent table, then the client cards", () => {
		mount();
		const table = screen.getByRole("table", { name: "Unit activity" });
		expect(
			card("Sales funnel").compareDocumentPosition(table) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			table.compareDocumentPosition(card("Cold or warm")) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});
	it("closes the activity section with where its figures came from", () => {
		mount();
		expect(
			screen.getByText(
				"Worked out from every activity the agents logged. You see the figures, never a client’s alias.",
			),
		).toBeVisible();
	});

	it("draws no recruitment funnel, unit events or Production", () => {
		mount();
		for (const name of ["Recruitment funnel", "Unit events", "Production"]) {
			expect(screen.queryByRole("region", { name })).toBeNull();
		}
	});
});

describe("SalesActivityScreen, a unit on its first day", () => {
	it("draws every section with nothing to put in any of them", () => {
		mount(brandNew);
		for (const name of ["Sales funnel", "Cold or warm", "By occupation"]) {
			expect(screen.getByRole("region", { name })).toBeVisible();
		}
		expect(screen.getByText("1 Sep")).toBeVisible();
		expect(screen.getByText("all agents")).toBeVisible();
		expect(screen.getByText("No agents to show yet.")).toBeVisible();
		expect(
			inCard("Sales funnel").getAllByText("one bucket: selling or hiring"),
		).toHaveLength(1);
	});
});

describe("SalesActivityScreen, the agent table", () => {
	const ranked: Sales["activity"] = {
		...noActivity("2025-11-03", "2026-09-16"),
		rows: [
			{
				agentCode: "KP",
				name: "Katrina Peralta",
				counts: { approached: 40, presented: 9, closed: 6, submitted: 2 },
				place: 1,
				crown: 1,
				tied: false,
				rankValue: 58,
			},
		],
		unit: { approached: 40, presented: 9, closed: 6, submitted: 2 },
	};

	it("reads the whole unit's four logged steps, and no Today card or Activity link", () => {
		mount({ activity: ranked });
		expect(
			screen.getByRole("row", { name: /Katrina Peralta/ }),
		).toHaveTextContent("Katrina Peralta1st40962");
		expect(screen.getByRole("row", { name: /The unit/ })).toHaveTextContent(
			"The unit40962",
		);
		expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Activity" })).toBeNull();
	});
});

describe("SalesActivityScreen, the agent filter and period switch", () => {
	const withToolbar = (): Partial<SalesActivityScreenProps> => ({
		period: { scope: "month", onPeriodChange: vi.fn() },
		filter: <button type="button">Agent filter</button>,
	});

	it("draws a passed filter in the period switch's row, just ahead of the switch", () => {
		mount({}, withToolbar());
		const slot = screen.getByRole("button", {
			name: "Agent filter",
		}).parentElement;
		expect(slot?.nextElementSibling).toContainElement(
			screen.getByRole("radiogroup"),
		);
	});

	it("draws the switch on the scope it is handed", () => {
		mount({}, { period: { scope: "year", onPeriodChange: vi.fn() } });
		expect(screen.getByRole("radio", { name: "Year to date" })).toBeChecked();
	});

	it("draws neither without them", () => {
		mount();
		expect(screen.queryByRole("radiogroup")).toBeNull();
		expect(screen.queryByRole("button", { name: "Agent filter" })).toBeNull();
	});
});

describe("SalesActivityScreen, the funnel caption", () => {
	it("names the agent the page is narrowed to in place of all agents", () => {
		mount({}, { agentName: "Mia Tan" });
		expect(
			inCard("Sales funnel").getByText("3 Nov 2025 – 16 Sep"),
		).toBeVisible();
		expect(inCard("Sales funnel").getByText("Mia Tan")).toBeVisible();
	});
});
