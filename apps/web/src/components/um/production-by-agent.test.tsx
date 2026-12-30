// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Production, ProductionNode } from "@/carrier/performance.server";
import { cellReading, crownIn } from "@/testing/crowns";
import { ProductionByAgent } from "./production-by-agent";

const agent = (
	over: Pick<ProductionNode, "agentCode" | "name"> & Partial<ProductionNode>,
): ProductionNode => ({
	own: { api: 0, cases: 0 },
	subtree: { api: 0, cases: 0 },
	below: 0,
	terminated: false,
	directs: [],
	...over,
});

const mia = agent({
	agentCode: "70180099",
	name: "Mia Tan",
	own: { api: 9_500, cases: 1 },
	subtree: { api: 9_500, cases: 1 },
});

const karina = agent({
	agentCode: "70180067",
	name: "Karina Villamor",
	subtree: { api: 9_500, cases: 1 },
	below: 1,
	directs: [mia],
});

// her downline would carry her to second on team figures; alone she is fourth
const teresita = agent({
	agentCode: "70180042",
	name: "Teresita Fajardo",
	own: { api: 36_500, cases: 1 },
	subtree: { api: 46_000, cases: 2 },
	below: 2,
	directs: [karina],
});

const rolly = agent({
	agentCode: "70180011",
	name: "Rolly Garcia",
	own: { api: 900_000, cases: 40 },
	subtree: { api: 900_000, cases: 40 },
	terminated: true,
});

const alex = agent({
	agentCode: "70106990",
	name: "Alex Sandoval",
	own: { api: 40_800, cases: 2 },
	subtree: { api: 40_800, cases: 2 },
});

const renato = agent({
	agentCode: "70180023",
	name: "Renato Lazaro",
	own: { api: 38_000, cases: 2 },
	subtree: { api: 38_000, cases: 2 },
});

// her share of the year rounds to nothing without being nothing
const katrina = agent({
	agentCode: "70180055",
	name: "Katrina Peralta",
	own: { api: 3_700, cases: 1 },
	subtree: { api: 3_700, cases: 1 },
});

const chona = agent({ agentCode: "70180077", name: "Chona Ramirez" });

const unit: Production = {
	tree: [teresita, rolly, alex, renato, katrina, chona],
	total: { api: 1_028_500, cases: 47 },
};

const NAMES = [
	"Teresita Fajardo",
	"Karina Villamor",
	"Mia Tan",
	"Rolly Garcia",
	"Alex Sandoval",
	"Renato Lazaro",
	"Katrina Peralta",
	"Chona Ramirez",
];

/** the table as first drawn: the top three, then a press for the rest */
function mountCollapsed(production: Production = unit) {
	render(<ProductionByAgent production={production} />);
}

/** the table opened to every agent, for readings past the top three */
async function mount(production: Production = unit) {
	mountCollapsed(production);
	const more = screen.queryByRole("button", { name: /more agent/ });
	if (more !== null) await userEvent.setup().click(more);
}

/** the agent rows in the order the table draws them, skipping the heads and the footer */
const onScreen = () =>
	screen
		.getAllByRole("row")
		.flatMap((row) => NAMES.filter((name) => row.textContent?.includes(name)));

/** the phone list's agents in the order drawn, skipping the total */
const onPhone = () =>
	within(screen.getByRole("list", { name: "Production by agent" }))
		.getAllByRole("listitem")
		.flatMap((item) =>
			NAMES.filter((name) => item.textContent?.includes(name)),
		);

const rowOf = (name: string) =>
	within(screen.getByRole("row", { name: new RegExp(name) }));

const itemOf = (name: string) =>
	within(screen.getByRole("list", { name: "Production by agent" }))
		.getAllByRole("listitem")
		.find((item) => item.textContent?.includes(name)) as HTMLElement;

const head = (name: string) => screen.getByRole("columnheader", { name });

const sortBy = (user: ReturnType<typeof userEvent.setup>, name: string) =>
	user.click(screen.getByRole("button", { name }));

/** the glyph a head wears: an arrow is a live sort, the up-down pair is a column at rest */
const glyphIn = (columnheader: HTMLElement) => {
	const svg = columnheader.querySelector("svg");
	// an svg's className is an SVGAnimatedString, so the class list is read off the attribute
	return svg?.getAttribute("class")?.split(" ") ?? [];
};

/**
 * the share bar in a row or item, as the value it was drawn at. the vendored progress keeps its
 * value off the root, so it is read back off the indicator's shift
 */
const barIn = (container: HTMLElement) => {
	const indicator = container.querySelector<HTMLElement>(
		"[data-slot=progress-indicator]",
	);
	const shift = /translateX\(-([\d.]+)%\)/.exec(
		indicator?.style.transform ?? "",
	);
	return shift === null ? Number.NaN : 100 - Number(shift[1]);
};

const BIGGEST_FIRST = [
	"Rolly Garcia",
	"Alex Sandoval",
	"Renato Lazaro",
	"Teresita Fajardo",
	"Mia Tan",
	"Katrina Peralta",
	// neither wrote anything themselves, so the two settle a to z against each other
	"Chona Ramirez",
	"Karina Villamor",
];

describe("ProductionByAgent, one flat table", () => {
	it("lays every agent at every level on one level, biggest own sales first", async () => {
		await mount();
		expect(onScreen()).toEqual(BIGGEST_FIRST);
		expect(head("Issued sales")).toHaveAttribute("aria-sort", "descending");
		expect(glyphIn(head("Issued sales"))).toContain("lucide-arrow-down");
		expect(glyphIn(head("Agent"))).toContain("lucide-arrow-up-down");
	});

	it("shows what each agent wrote alone, never their downline's", async () => {
		await mount();
		expect(rowOf("Teresita Fajardo").getByText("₱36,500")).toBeVisible();
		expect(screen.queryByText("₱46,000")).not.toBeInTheDocument();
		expect(rowOf("Teresita Fajardo").getByText("1")).toBeVisible();
		expect(rowOf("Karina Villamor").getByText("₱0")).toBeVisible();
	});

	it("carries no By team reading, no downline disclosure and no month label", async () => {
		await mount();
		expect(screen.queryByRole("radio")).not.toBeInTheDocument();
		expect(screen.queryByText("By team")).not.toBeInTheDocument();
		expect(screen.queryByText(/\(\+\d+\)/)).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /downline/ }),
		).not.toBeInTheDocument();
		expect(screen.queryByText(/to date|September/)).not.toBeInTheDocument();
	});
});

describe("ProductionByAgent, sorting", () => {
	it("orders by name, and turns round on a second press", async () => {
		const user = userEvent.setup();
		await mount();
		await sortBy(user, "Agent");

		expect(onScreen()).toEqual([
			"Alex Sandoval",
			"Chona Ramirez",
			"Karina Villamor",
			"Katrina Peralta",
			"Mia Tan",
			"Renato Lazaro",
			"Rolly Garcia",
			"Teresita Fajardo",
		]);
		expect(head("Agent")).toHaveAttribute("aria-sort", "ascending");
		expect(glyphIn(head("Agent"))).toContain("lucide-arrow-up");
		expect(head("Issued sales")).not.toHaveAttribute("aria-sort");

		await sortBy(user, "Agent");
		expect(onScreen()[0]).toBe("Teresita Fajardo");
		expect(head("Agent")).toHaveAttribute("aria-sort", "descending");
	});

	it("turns issued sales round to smallest first", async () => {
		const user = userEvent.setup();
		await mount();
		await sortBy(user, "Issued sales");

		expect(onScreen()).toEqual([
			"Chona Ramirez",
			"Karina Villamor",
			"Katrina Peralta",
			"Mia Tan",
			"Teresita Fajardo",
			"Renato Lazaro",
			"Alex Sandoval",
			"Rolly Garcia",
		]);
		expect(head("Issued sales")).toHaveAttribute("aria-sort", "ascending");
	});

	it("orders by own cases, largest first, then smallest first", async () => {
		const user = userEvent.setup();
		await mount();
		await sortBy(user, "Cases");

		// equal counts fall back to a to z in either direction
		expect(onScreen()).toEqual([
			"Rolly Garcia",
			"Alex Sandoval",
			"Renato Lazaro",
			"Katrina Peralta",
			"Mia Tan",
			"Teresita Fajardo",
			"Chona Ramirez",
			"Karina Villamor",
		]);
		expect(head("Cases")).toHaveAttribute("aria-sort", "descending");

		await sortBy(user, "Cases");
		expect(onScreen()).toEqual([
			"Chona Ramirez",
			"Karina Villamor",
			"Katrina Peralta",
			"Mia Tan",
			"Teresita Fajardo",
			"Alex Sandoval",
			"Renato Lazaro",
			"Rolly Garcia",
		]);
		expect(head("Cases")).toHaveAttribute("aria-sort", "ascending");
	});

	it("sorts no share: there are three presses and no more", async () => {
		await mount();
		expect(
			screen.getAllByRole("columnheader").map((th) => th.textContent),
		).toEqual(["Agent", "Issued sales", "Cases"]);
		expect(screen.queryByRole("columnheader", { name: "Share" })).toBeNull();
	});
});

describe("ProductionByAgent, the figures", () => {
	it("draws the share of the unit's sales as a bar and prints it in the sales cell", async () => {
		await mount({
			tree: [
				agent({
					agentCode: "70106990",
					name: "Alex Sandoval",
					own: { api: 150_000, cases: 3 },
				}),
				agent({
					agentCode: "70180023",
					name: "Renato Lazaro",
					own: { api: 50_000, cases: 1 },
				}),
			],
			total: { api: 200_000, cases: 4 },
		});

		const [, sales] = rowOf("Renato Lazaro").getAllByRole("cell");
		const cell = within(sales as HTMLElement);
		expect(cell.getByText("₱50,000")).toBeVisible();
		expect(cell.getByText("25%")).toBeVisible();
		expect(barIn(sales as HTMLElement)).toBe(25);
		expect(barIn(itemOf("Alex Sandoval"))).toBe(75);
	});

	it("separates a share too small to round to one from a share of nothing", async () => {
		await mount();
		expect(rowOf("Katrina Peralta").getByText("<1%")).toBeVisible();
		expect(rowOf("Chona Ramirez").getByText("0%")).toBeVisible();
		expect(
			barIn(rowOf("Chona Ramirez").getAllByRole("cell")[1] as HTMLElement),
		).toBe(0);
	});

	it("reads no share and draws no bar where the period nets to nothing", async () => {
		await mount({
			// one sale written and one reversed net to nothing, so the denominator settles at zero
			tree: [
				agent({
					agentCode: "70180042",
					name: "Teresita Fajardo",
					own: { api: 20_000, cases: 1 },
				}),
				agent({
					agentCode: "70106990",
					name: "Alex Sandoval",
					own: { api: -20_000, cases: -1 },
				}),
			],
			total: { api: 0, cases: 0 },
		});

		const [, sales] = rowOf("Teresita Fajardo").getAllByRole("cell");
		expect(within(sales as HTMLElement).getByText("—")).toBeVisible();
		expect(barIn(sales as HTMLElement)).toBe(0);
	});

	it("marks an agent whose termination date has arrived", async () => {
		await mount();
		expect(rowOf("Rolly Garcia").getByText("Terminated")).toBeVisible();
		expect(
			rowOf("Alex Sandoval").queryByText("Terminated"),
		).not.toBeInTheDocument();
	});

	it("foots the table with the unit's own total", async () => {
		await mount();
		const footer = within(screen.getByRole("row", { name: /Unit total/ }));
		expect(footer.getByText("₱1,028,500")).toBeVisible();
		expect(footer.getByText("47")).toBeVisible();
	});

	it("says there is nobody yet rather than drawing an empty table", async () => {
		await mount({ tree: [], total: { api: 0, cases: 0 } });
		expect(screen.getByText("No agents yet")).toBeVisible();
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
	});
});

describe("ProductionByAgent, the crowns", () => {
	it("crowns the top three on their own sales and captions what the crowns mark", async () => {
		await mount();
		expect(crownIn("Rolly Garcia")).toEqual({
			reads: "1st",
			metal: "text-rank-gold",
		});
		expect(crownIn("Alex Sandoval")).toEqual({
			reads: "2nd",
			metal: "text-rank-silver",
		});
		expect(crownIn("Renato Lazaro")).toEqual({
			reads: "3rd",
			metal: "text-rank-bronze",
		});
		// her downline no longer counts toward her, so she runs fourth
		expect(crownIn("Teresita Fajardo")).toBeNull();
		expect(screen.queryByText(/Crowns mark/)).toBeNull();
	});

	it("reads photo, name, crown, then the termination; no place printed", async () => {
		await mount();
		expect(cellReading("Rolly Garcia")).toBe("RGRolly Garcia1stTerminated");
		expect(cellReading("Teresita Fajardo")).toBe("TFTeresita Fajardo");
		expect(screen.queryByText(/#\d/)).toBeNull();
	});

	it("crowns agents level on own sales with one place, the tie said to a screen reader alone", async () => {
		const level = { ...teresita, own: renato.own };
		await mount({
			tree: [level, rolly, alex, renato, katrina, chona],
			total: { api: 1_030_000, cases: 48 },
		});
		expect(crownIn("Renato Lazaro")).toEqual({
			reads: "3rd",
			metal: "text-rank-bronze",
		});
		expect(crownIn("Teresita Fajardo")).toEqual({
			reads: "3rd",
			metal: "text-rank-bronze",
		});
		expect(cellReading("Teresita Fajardo")).toBe("TFTeresita Fajardo3rd, tied");
		expect(cellReading("Rolly Garcia")).not.toMatch(/tied/);
		for (const said of screen.getAllByText(/tied/))
			expect(said).toHaveClass("sr-only");
	});

	it("keeps the crowns on the same three when the table is re-sorted by name", async () => {
		const user = userEvent.setup();
		await mount();
		await sortBy(user, "Agent");

		// the crown marks the standing, so it stays where it was won rather than on the first rows
		expect(onScreen().slice(0, 3)).toEqual([
			"Alex Sandoval",
			"Chona Ramirez",
			"Karina Villamor",
		]);
		expect(crownIn("Rolly Garcia")?.reads).toBe("1st");
		expect(crownIn("Alex Sandoval")?.reads).toBe("2nd");
		expect(crownIn("Renato Lazaro")?.reads).toBe("3rd");
		expect(crownIn("Chona Ramirez")).toBeNull();
	});
});

describe("ProductionByAgent, the phone list", () => {
	it("lists every agent biggest first, with no column to press", async () => {
		await mount();
		expect(onPhone()).toEqual(BIGGEST_FIRST);
		const list = within(
			screen.getByRole("list", { name: "Production by agent" }),
		);
		expect(list.queryByRole("button")).not.toBeInTheDocument();
	});

	it("puts name and sales on the first line, share and cases on the second", async () => {
		await mount();
		const [first, second] = itemOf("Alex Sandoval").children;
		expect(
			within(first as HTMLElement).getByText("Alex Sandoval"),
		).toBeVisible();
		expect(within(first as HTMLElement).getByText("₱40,800")).toBeVisible();
		expect(within(second as HTMLElement).getByText("4%")).toBeVisible();
		expect(within(second as HTMLElement).getByText("2 cases")).toBeVisible();
		const miaSecond = itemOf("Mia Tan").children[1] as HTMLElement;
		expect(within(miaSecond).getByText("1%")).toBeVisible();
		expect(within(miaSecond).getByText("1 case")).toBeVisible();
	});

	it("carries the crown beside the name and the Terminated chip on the second line", async () => {
		await mount();
		const [first, second] = itemOf("Rolly Garcia").children;
		expect(within(first as HTMLElement).getByText("1st")).toHaveClass(
			"sr-only",
		);
		expect(first).not.toHaveTextContent("Terminated");
		expect(second).toHaveTextContent("Terminated");
	});

	it("closes on the unit's total, sales and cases", async () => {
		await mount();
		const items = within(
			screen.getByRole("list", { name: "Production by agent" }),
		).getAllByRole("listitem");
		const totalItem = items.at(-1) as HTMLElement;
		expect(within(totalItem).getByText("Unit total")).toBeVisible();
		expect(within(totalItem).getByText("₱1,028,500")).toBeVisible();
		expect(within(totalItem).getByText("47 cases")).toBeVisible();
	});
});

describe("ProductionByAgent, Table | Visual", () => {
	const tab = (name: string) => screen.getByRole("tab", { name });

	it("opens on the table, the tabs exposed as a list with selected state", async () => {
		await mount();
		expect(
			screen.getByRole("tablist", { name: "Production by agent view" }),
		).toBeInTheDocument();
		expect(tab("Table")).toHaveAttribute("aria-selected", "true");
		expect(tab("Visual")).toHaveAttribute("aria-selected", "false");
		expect(
			screen.getByRole("table", { name: "Production by agent" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("img", { name: /^Team tree/ })).toBeNull();
	});

	it("switches to roots on a press and back again", async () => {
		const user = userEvent.setup();
		await mount();
		await user.click(tab("Visual"));
		expect(tab("Visual")).toHaveAttribute("aria-selected", "true");
		expect(tab("Table")).toHaveAttribute("aria-selected", "false");
		expect(screen.getByRole("img", { name: /^Team tree/ })).toBeInTheDocument();
		expect(screen.queryByRole("table")).toBeNull();

		await user.click(tab("Table"));
		expect(tab("Table")).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("table")).toBeInTheDocument();
	});

	it("switches with the arrow keys", async () => {
		const user = userEvent.setup();
		await mount();
		await user.click(tab("Table"));
		await user.keyboard("{ArrowRight}");
		expect(tab("Visual")).toHaveAttribute("aria-selected", "true");
		expect(tab("Visual")).toHaveFocus();
		expect(screen.getByRole("img", { name: /^Team tree/ })).toBeInTheDocument();

		await user.keyboard("{ArrowLeft}");
		expect(tab("Table")).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("table")).toBeInTheDocument();
	});

	it("offers no switch when there is nobody to draw", async () => {
		await mount({ tree: [], total: { api: 0, cases: 0 } });
		expect(screen.queryByRole("tablist")).toBeNull();
	});
});

describe("ProductionByAgent, the top three", () => {
	const TWELVE = [
		"Abby Cruz",
		"Ben Dizon",
		"Carla Espino",
		"Dante Flores",
		"Ella Gomez",
		"Fidel Hizon",
		"Gina Ilagan",
		"Hector Jose",
		"Ines Katigbak",
		"Jun Lopez",
		"Kaye Manalo",
		"Leo Navarro",
	];
	// the first named writes least, so a to z and biggest first open on different rows
	const twelve: Production = {
		tree: TWELVE.map((name, at) =>
			agent({
				agentCode: `7020${String(at).padStart(4, "0")}`,
				name,
				own: { api: (at + 1) * 10_000, cases: at + 1 },
			}),
		),
		total: { api: 780_000, cases: 78 },
	};

	const bodyNames = () =>
		within(screen.getAllByRole("rowgroup")[1] as HTMLElement)
			.getAllByRole("row")
			.flatMap((row) =>
				TWELVE.filter((name) => row.textContent?.includes(name)),
			);

	it("shows the top three and a press for the other nine, the footer still totalling all twelve", () => {
		mountCollapsed(twelve);
		expect(bodyNames()).toEqual(["Leo Navarro", "Kaye Manalo", "Jun Lopez"]);
		const more = screen.getByRole("button", { name: "+9 more agents" });
		expect(more).toHaveAttribute("aria-expanded", "false");
		expect(more).toHaveAttribute(
			"aria-controls",
			screen.getByRole("table").getAttribute("id"),
		);
		const footer = within(screen.getByRole("row", { name: /Unit total/ }));
		expect(footer.getByText("₱780,000")).toBeVisible();
		expect(footer.getByText("78")).toBeVisible();
	});

	it("opens to all twelve on a press and offers to fold back to the top three", async () => {
		const user = userEvent.setup();
		mountCollapsed(twelve);
		await user.click(screen.getByRole("button", { name: "+9 more agents" }));

		expect(bodyNames()).toEqual([...TWELVE].reverse());
		expect(screen.getByRole("button", { name: "Show top 3" })).toHaveAttribute(
			"aria-expanded",
			"true",
		);

		await user.click(screen.getByRole("button", { name: "Show top 3" }));
		expect(bodyNames()).toHaveLength(3);
	});

	it("shows the top three of the new order when re-sorted while folded", async () => {
		const user = userEvent.setup();
		mountCollapsed(twelve);
		await sortBy(user, "Agent");

		expect(bodyNames()).toEqual(["Abby Cruz", "Ben Dizon", "Carla Espino"]);
		expect(
			screen.getByRole("button", { name: "+9 more agents" }),
		).toBeVisible();
	});

	it("draws no press with three agents or fewer", () => {
		mountCollapsed({ tree: [rolly, alex, renato], total: unit.total });
		expect(onScreen()).toEqual([
			"Rolly Garcia",
			"Alex Sandoval",
			"Renato Lazaro",
		]);
		expect(
			screen.queryByRole("button", { name: /more agent|Show top/ }),
		).toBeNull();
	});
});
