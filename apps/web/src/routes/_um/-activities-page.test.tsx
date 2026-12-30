// @vitest-environment jsdom
import "@/testing/dom";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
	deleteCatalogueCategory,
	renameCatalogueCategory,
} from "@/activity/compose-catalogue.functions";
import type { ComposerCategory } from "@/activity/compose-catalogue.server";
import type { RecruitListProps } from "@/components/recruit/recruit-list";
import type { CategoryManagerProps } from "@/components/um/category-manager";
import type { RecruitmentActivityScreenProps } from "@/components/um/recruitment-activity-screen";
import type { SalesActivityScreenProps } from "@/components/um/sales-activity-screen";
import type { UnitEventsScreenProps } from "@/components/um/unit-events-screen";
import type {
	RecruitmentPage,
	SalesPage,
	UnitEventsPage,
} from "@/home/activities.server";
import type { RecruitRow } from "@/recruit/recruit-record.server";
import { Route as Categories } from "./activities.categories";
import { Route as Activities } from "./activities.index";
import { Route as Recruitment } from "./recruitment.index";
import { Route as Sales } from "./sales";

// the endpoints resolve bindings `cloudflare:workers` refuses a test; each loader is stood in below
vi.mock("@/home/activities.functions", () => ({}));
vi.mock("@/recruit/recruit-record.functions", () => ({
	addRecruitByHand: vi.fn(),
}));
vi.mock("@/activity/compose-catalogue.functions", () => ({
	addCatalogueActivity: vi.fn(),
	addCatalogueCategory: vi.fn(),
	addCatalogueVariant: vi.fn(),
	deleteCatalogueActivity: vi.fn(),
	deleteCatalogueCategory: vi.fn(),
	deleteCatalogueVariant: vi.fn(),
	renameCatalogueActivity: vi.fn(),
	renameCatalogueCategory: vi.fn(),
	renameCatalogueVariant: vi.fn(),
}));
vi.mock("@/activity/unit-event.functions", () => ({
	logUnitEvent: vi.fn(),
	removeUnitEventGroup: vi.fn(),
	untickUnitEventAttendee: vi.fn(),
}));

// the screens stand in for themselves: what they draw is their own tests', the addresses they ask
// for and the reads they are handed are this one's
const mounted = vi.hoisted(() => ({
	sales: null as SalesActivityScreenProps | null,
	recruitment: null as RecruitmentActivityScreenProps | null,
	recruits: null as RecruitListProps | null,
	unitEvents: null as UnitEventsScreenProps | null,
	categories: null as CategoryManagerProps | null,
}));
// sales draws itself: the period switch it carries is the route's navigation
vi.mock("@/components/um/sales-activity-screen", async (importOriginal) => {
	const { SalesActivityScreen } =
		await importOriginal<
			typeof import("@/components/um/sales-activity-screen")
		>();
	return {
		SalesActivityScreen: (props: SalesActivityScreenProps) => {
			mounted.sales = props;
			return <SalesActivityScreen {...props} />;
		},
	};
});
vi.mock("@/components/um/recruitment-activity-screen", () => ({
	RecruitmentActivityScreen: (props: RecruitmentActivityScreenProps) => {
		mounted.recruitment = props;
		return props.filter;
	},
}));
vi.mock("@/components/recruit/recruit-list", () => ({
	RecruitList: (props: RecruitListProps) => {
		mounted.recruits = props;
		return (
			<ul>
				{props.recruits.map((recruit) => (
					<li key={recruit.id}>{props.recruitLink?.(recruit)}</li>
				))}
			</ul>
		);
	},
}));
vi.mock("@/components/um/category-manager", () => ({
	CategoryManager: (props: CategoryManagerProps) => {
		mounted.categories = props;
		return <nav aria-label="Breadcrumb">{props.backLink}</nav>;
	},
}));
vi.mock("@/components/um/unit-events-screen", () => ({
	UnitEventsScreen: (props: UnitEventsScreenProps) => {
		mounted.unitEvents = props;
		return (
			<>
				<h2>Unit events</h2>
				{props.filter}
			</>
		);
	},
}));

const SPAN = "scope=custom&from=2026-09-01&to=2026-09-12";

// the sales read hands the switch its days; the recruitment day marks the current month, the
// address with no month on it
const sales: SalesPage = {
	activity: {
		span: { start: "2026-09-01", end: "2026-09-12" },
		rows: [],
		unit: { approached: 0, presented: 0, closed: 0, submitted: 0 },
	},
	funnel: [],
	clients: { warmth: [], noWarmth: 0, occupations: [] },
	bounds: { earliest: "2026-03-02", latest: "2026-09-16" },
	choices: [],
	agent: null,
};
const recruits = [
	{ id: "r-jun", name: "Jun Dela Pena" },
	{ id: "r-paolo", name: "Paolo Reyes" },
] as RecruitRow[];
const recruitment = {
	date: "2026-09-16",
	choices: [],
	agent: null,
	recruits,
} as unknown as RecruitmentPage;
const unitEvents = {
	date: "2026-09-16",
	choices: [],
	agent: null,
} as unknown as UnitEventsPage;
// the chips and their pencil draw once there is a category to show
const catalogue: ComposerCategory[] = [
	{
		id: "advertisement",
		name: "Advertisement",
		activityCount: 0,
		activities: [],
	},
];

/** the three pages under the ids the real tree gives them, each loader handing its fixture */
function mount(url: string) {
	mounted.sales = null;
	mounted.recruitment = null;
	mounted.recruits = null;
	mounted.unitEvents = null;
	mounted.categories = null;
	const root = createRootRoute({ component: Outlet });
	const um = createRoute({ getParentRoute: () => root, id: "_um" });
	const sale = createRoute({
		getParentRoute: () => um,
		path: "sales",
		validateSearch: Sales.options.validateSearch,
		search: Sales.options.search,
		loader: () => sales,
		component: Sales.options.component,
	});
	const recruiting = createRoute({
		getParentRoute: () => um,
		path: "recruitment",
	});
	const recruitingIndex = createRoute({
		getParentRoute: () => recruiting,
		path: "/",
		validateSearch: Recruitment.options.validateSearch,
		loader: () => recruitment,
		component: Recruitment.options.component,
	});
	const recruit = createRoute({
		getParentRoute: () => recruiting,
		path: "$recruitId",
	});
	const activities = createRoute({
		getParentRoute: () => um,
		path: "activities",
	});
	const activitiesIndex = createRoute({
		getParentRoute: () => activities,
		path: "/",
		loader: () => ({ catalogue, unitEvents }),
		component: Activities.options.component,
	});
	const categories = createRoute({
		getParentRoute: () => activities,
		path: "categories",
		loader: () => catalogue,
		component: Categories.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([
			um.addChildren([
				sale,
				recruiting.addChildren([recruitingIndex, recruit]),
				activities.addChildren([activitiesIndex, categories]),
			]),
		]),
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	return router;
}

async function mountPage<Key extends keyof typeof mounted>(
	key: Key,
	url: string,
) {
	const router = mount(url);
	const props = await waitFor(() => {
		const props = mounted[key];
		if (props === null) throw new Error(`${key} has not mounted`);
		return props as NonNullable<(typeof mounted)[Key]>;
	});
	return { props, router };
}

describe("/activities", () => {
	it("is one page: the catalogue under its heading, the unit events section below it", async () => {
		const { props } = await mountPage("unitEvents", "/activities");

		expect(
			screen.getByRole("heading", { level: 1, name: "Activities" }),
		).toBeInTheDocument();
		expect(props.unitEvents).toBe(unitEvents);
		expect(props.onLog).toBeTypeOf("function");
		const catalogueHeading = screen.getByRole("heading", { level: 1 });
		const unitEventsHeading = screen.getByRole("heading", {
			level: 2,
			name: "Unit events",
		});
		expect(
			catalogueHeading.compareDocumentPosition(unitEventsHeading) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("links its pencil on to the categories page", async () => {
		await mountPage("unitEvents", "/activities");

		expect(
			screen.getByRole("link", { name: "Edit categories" }),
		).toHaveAttribute("href", "/activities/categories");
	});

	it("carries no tab strip", async () => {
		await mountPage("unitEvents", "/activities");

		expect(screen.queryByRole("navigation", { name: "Activities" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Types" })).toBeNull();
	});
});

describe("/activities/categories", () => {
	const rename = { categoryId: "advertisement", name: "Ads" };
	const removal = { categoryId: "advertisement" };

	it("hands the manager the catalogue, with its crumb back to Activities", async () => {
		const { props } = await mountPage("categories", "/activities/categories");

		expect(props.categories).toBe(catalogue);
		expect(screen.getByRole("link", { name: "Activities" })).toHaveAttribute(
			"href",
			"/activities",
		);
	});

	it("re-reads the catalogue once a rename or a delete lands", async () => {
		vi.mocked(renameCatalogueCategory).mockResolvedValue({ ok: true });
		vi.mocked(deleteCatalogueCategory).mockResolvedValue({
			ok: true,
			movedActivityCount: 0,
		});
		const { props, router } = await mountPage(
			"categories",
			"/activities/categories",
		);
		const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();

		await act(() => props.onRenameCategory(rename));
		expect(renameCatalogueCategory).toHaveBeenCalledWith(
			expect.objectContaining({ data: rename }),
		);
		await act(() => props.onDeleteCategory(removal));
		expect(deleteCatalogueCategory).toHaveBeenCalledWith(
			expect.objectContaining({ data: removal }),
		);
		expect(invalidate).toHaveBeenCalledTimes(2);
	});

	it("hands a refusal back as it came and leaves the catalogue unread", async () => {
		const refused = { ok: false, reason: "unknown_category" } as const;
		vi.mocked(renameCatalogueCategory).mockResolvedValue(refused);
		const { props, router } = await mountPage(
			"categories",
			"/activities/categories",
		);
		const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue();

		await expect(props.onRenameCategory(rename)).resolves.toEqual(refused);
		expect(invalidate).not.toHaveBeenCalled();
	});
});

describe("/sales", () => {
	it("mounts its screen on its own read, under a heading naming the page", async () => {
		const { props } = await mountPage("sales", "/sales");
		expect(props.sales).toBe(sales);
		expect(
			screen.getByRole("heading", { level: 1, name: "Sales" }),
		).toBeInTheDocument();
	});

	it("carries the period switch over the days the sales read names", async () => {
		mount(`/sales?${SPAN}`);

		expect(
			await screen.findByRole("radiogroup", { name: "Period" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Change the range/ }),
		).toHaveTextContent(/Sep/);
	});

	it("reads Sales over the span picked", async () => {
		const router = mount("/sales");

		await userEvent.click(
			await screen.findByRole("radio", { name: "Year to date" }),
		);

		await waitFor(() =>
			expect(router.state.location.search).toEqual({ scope: "year" }),
		);
		expect(router.state.location.pathname).toBe("/sales");
	});

	it("leaves the month to date off the address, the period it opens on", async () => {
		const router = mount("/sales?scope=year");

		await userEvent.click(
			await screen.findByRole("radio", { name: "Month to date" }),
		);

		await waitFor(() => expect(router.state.location.href).toBe("/sales"));
	});
});

describe("/recruitment", () => {
	it("mounts the funnel on its own read, under a heading naming the page", async () => {
		const { props } = await mountPage("recruitment", "/recruitment");
		expect(props.recruitment).toBe(recruitment);
		expect(
			screen.getByRole("heading", { level: 1, name: "Recruitment" }),
		).toBeInTheDocument();
	});

	it("lists the recruits below it under their own heading, each opening their page", async () => {
		const { props } = await mountPage("recruits", "/recruitment");
		expect(props.recruits).toBe(recruits);

		expect(
			screen.getByRole("heading", { level: 2, name: "Recruits" }),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Jun Dela Pena" })).toHaveAttribute(
			"href",
			"/recruitment/r-jun",
		);
		expect(screen.getByRole("link", { name: "Paolo Reyes" })).toHaveAttribute(
			"href",
			"/recruitment/r-paolo",
		);
	});

	it("carries no period switch", async () => {
		await mountPage("recruitment", `/recruitment?${SPAN}`);

		expect(screen.queryByRole("radiogroup", { name: "Period" })).toBeNull();
	});

	it("puts the month picked on the address", async () => {
		const { props, router } = await mountPage("recruitment", "/recruitment");

		act(() => {
			props.onRecruitMonth("2026-08");
		});

		await waitFor(() =>
			expect(router.state.location.href).toBe(
				"/recruitment?recruitMonth=2026-08",
			),
		);
	});

	it("drops the month from the address when it steps back onto the current one", async () => {
		const { props, router } = await mountPage(
			"recruitment",
			"/recruitment?recruitMonth=2026-08",
		);

		act(() => {
			props.onRecruitMonth("2026-09");
		});

		await waitFor(() =>
			expect(router.state.location.href).toBe("/recruitment"),
		);
	});
});
