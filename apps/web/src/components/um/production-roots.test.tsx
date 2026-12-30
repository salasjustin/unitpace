// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Production, ProductionNode } from "@/carrier/performance.server";
import { layoutRoots, ProductionRoots } from "./production-roots";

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
	agentCode: "mia",
	name: "Mia Tan",
	own: { api: 9_500, cases: 1 },
	subtree: { api: 9_500, cases: 1 },
});

// wrote nothing herself; her team is mia's
const karina = agent({
	agentCode: "karina",
	name: "Karina Villamor",
	subtree: { api: 9_500, cases: 1 },
	below: 1,
	directs: [mia],
});

const teresita = agent({
	agentCode: "teresita",
	name: "Teresita Fajardo",
	own: { api: 36_500, cases: 1 },
	subtree: { api: 46_000, cases: 2 },
	below: 2,
	directs: [karina],
});

const rolly = agent({
	agentCode: "rolly",
	name: "Rolly Garcia",
	own: { api: 20_000, cases: 2 },
	subtree: { api: 20_000, cases: 2 },
	terminated: true,
});

const alex = agent({
	agentCode: "alex",
	name: "Alex Sandoval",
	own: { api: 40_800, cases: 2 },
	subtree: { api: 40_800, cases: 2 },
});

const katrina = agent({
	agentCode: "katrina",
	name: "Katrina Peralta",
	own: { api: 3_700, cases: 1 },
	subtree: { api: 3_700, cases: 1 },
});

const chona = agent({ agentCode: "chona", name: "Chona Ramirez" });

const unit: Production = {
	tree: [teresita, rolly, alex, katrina, chona],
	total: { api: 110_500, cases: 7 },
};

const EVERYONE = [
	"teresita",
	"karina",
	"mia",
	"rolly",
	"alex",
	"katrina",
	"chona",
];

function mount(production: Production = unit) {
	const { container } = render(<ProductionRoots production={production} />);
	return container;
}

const personIn = (container: HTMLElement, code: string) =>
	container.querySelector(`[data-agent-code="${code}"]`) as SVGGElement;

const dotOf = (container: HTMLElement, code: string) =>
	personIn(container, code).querySelector("circle") as SVGCircleElement;

const radiusOf = (container: HTMLElement, code: string) =>
	Number(dotOf(container, code).getAttribute("r"));

describe("ProductionRoots, the drawing", () => {
	it("draws the unit at the top and one dot per person", () => {
		const container = mount();
		const svg = screen.getByRole("img", { name: /^Team tree/ });
		expect(svg.querySelectorAll("[data-unit]")).toHaveLength(1);
		expect(svg.querySelectorAll("[data-agent-code]")).toHaveLength(
			EVERYONE.length,
		);
		for (const code of EVERYONE)
			expect(personIn(container, code).querySelectorAll("circle")).toHaveLength(
				1,
			);
	});

	it("hangs each level below the one it reports to", () => {
		const { unit: top, people } = layoutRoots(unit);
		const y = (code: string) =>
			people.find((person) => person.agentCode === code)?.y ?? Number.NaN;
		expect(y("teresita")).toBeGreaterThan(top.y);
		expect(y("alex")).toBe(y("teresita"));
		expect(y("karina")).toBeGreaterThan(y("teresita"));
		expect(y("mia")).toBeGreaterThan(y("karina"));
	});

	it("sizes each dot by the person's own sales, largest seller largest", () => {
		const container = mount();
		const bySales = ["alex", "teresita", "rolly", "mia", "katrina"];
		const radii = bySales.map((code) => radiusOf(container, code));
		expect(radii).toEqual([...radii].sort((a, b) => b - a));
		expect(new Set(radii).size).toBe(radii.length);
		// area follows sales: the radius ratio is the root of the sales ratio
		expect(
			radiusOf(container, "alex") / radiusOf(container, "mia"),
		).toBeCloseTo(Math.sqrt(40_800 / 9_500), 5);
	});

	it("thickens each line with the team total flowing up it, dashing a line that carries nothing", () => {
		const { links } = layoutRoots(unit);
		const width = (code: string) =>
			links.find((line) => line.key === code)?.width ?? Number.NaN;
		expect(width("teresita")).toBeGreaterThan(width("alex"));
		expect(width("alex")).toBeGreaterThan(width("rolly"));
		expect(width("karina")).toBe(width("mia"));
		expect(links.find((line) => line.key === "chona")?.dashed).toBe(true);
		expect(links.find((line) => line.key === "alex")?.dashed).toBe(false);
	});

	it("rings a person with nothing issued rather than drawing a dot", () => {
		const container = mount();
		for (const code of ["chona", "karina"]) {
			const ring = dotOf(container, code);
			expect(ring).toHaveAttribute("data-ring");
			expect(ring).toHaveAttribute("stroke-dasharray");
		}
		expect(dotOf(container, "alex")).not.toHaveAttribute("data-ring");
	});

	it("greys a terminated person's dot and still sizes it by their sales", () => {
		const container = mount();
		const rollyDot = dotOf(container, "rolly");
		expect(rollyDot).toHaveClass("fill-(--slate-300)");
		expect(dotOf(container, "alex")).not.toHaveClass("fill-(--slate-300)");
		expect(radiusOf(container, "rolly")).toBeGreaterThan(
			radiusOf(container, "mia"),
		);
		expect(screen.getByText(/Grey: terminated\.$/)).toBeInTheDocument();
	});

	it("writes the unit's total and each leader's team total, and no one else's figures", () => {
		const container = mount();
		expect(container.querySelector("[data-unit]")?.textContent).toBe(
			"Unit · ₱111k",
		);
		const written = [...container.querySelectorAll("[data-team]")].map(
			(line) => [
				line.closest("[data-agent-code]")?.getAttribute("data-agent-code"),
				line.textContent,
			],
		);
		expect(written).toEqual([
			["teresita", "team ₱46k"],
			["karina", "team ₱9.5k"],
		]);
		expect(personIn(container, "alex").textContent).toBe("Alex");
	});

	it("greys a terminated person's ring as it greys their dot, apart from an active ₱0", () => {
		const nena = agent({
			agentCode: "nena",
			name: "Nena Cruz",
			terminated: true,
		});
		const container = mount({ ...unit, tree: [...unit.tree, nena] });
		const ring = dotOf(container, "nena");
		expect(ring).toHaveAttribute("data-ring");
		expect(ring).toHaveClass("stroke-(--slate-300)");
		expect(dotOf(container, "chona")).not.toHaveClass("stroke-(--slate-300)");
		expect(dotOf(container, "chona")).toHaveClass(
			"stroke-(--text-placeholder)",
		);
	});

	it("says a dashed ring is ₱0 or less, which a reversal can net to", () => {
		mount();
		expect(screen.getByText(/Dashed: ₱0 or less\./)).toBeInTheDocument();
		expect(screen.queryByText(/nothing issued yet/)).toBeNull();
	});

	it("says nothing of greying where nobody is terminated", () => {
		mount({ tree: [alex, katrina], total: { api: 44_500, cases: 3 } });
		expect(screen.queryByText(/Grey: terminated/)).toBeNull();
	});
});

describe("ProductionRoots, the text alternative", () => {
	it("lists the unit and everyone under it, with own sales and a leader's team", () => {
		mount();
		const reading = within(screen.getByRole("list", { name: "Team tree" }));
		const items = reading.getAllByRole("listitem");
		// the unit plus every person
		expect(items).toHaveLength(EVERYONE.length + 1);
		expect(items[0]).toHaveTextContent(/^Unit, ₱110,500/);
		const itemOf = (name: string) =>
			items.find((item) => item.textContent?.startsWith(name));
		expect(itemOf("Teresita Fajardo")).toHaveTextContent(
			/^Teresita Fajardo, own sales ₱36,500, team ₱46,000/,
		);
		expect(itemOf("Alex Sandoval")).toHaveTextContent(
			/^Alex Sandoval, own sales ₱40,800$/,
		);
		expect(itemOf("Rolly Garcia")).toHaveTextContent(/, terminated$/);
		// mia sits inside karina's item, who sits inside teresita's
		expect(
			within(itemOf("Karina Villamor") as HTMLElement).getByText(/^Mia Tan/),
		).toBeInTheDocument();
	});
});

describe("ProductionRoots, the scroll", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	/** the box the drawing scrolls in, measured as a panel narrower than the tree */
	const scrollerOf = (container: HTMLElement) =>
		container.querySelector("svg")?.parentElement as HTMLElement;

	it("opens centred on the unit rather than at the far-left branch", () => {
		vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
		const container = mount();
		const { unit: top } = layoutRoots(unit);
		expect(top.x).toBeGreaterThan(100);
		expect(scrollerOf(container).scrollLeft).toBe(top.x - 100);
	});

	it("centres again on a new period's tree", () => {
		vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
		const { container, rerender } = render(
			<ProductionRoots production={unit} />,
		);
		const box = scrollerOf(container);
		box.scrollLeft = 0;
		const year: Production = {
			tree: [...unit.tree, agent({ agentCode: "dado", name: "Dado Reyes" })],
			total: unit.total,
		};
		rerender(<ProductionRoots production={year} />);
		expect(box.scrollLeft).toBe(layoutRoots(year).unit.x - 100);
	});
});
