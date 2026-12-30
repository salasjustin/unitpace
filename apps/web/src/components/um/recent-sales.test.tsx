// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type {
	RecentSale,
	RecentSalesPage,
} from "@/carrier/issued-sales.server";
import { LOAD_MORE_FAILED, RecentSales } from "./recent-sales";

const sale = (over: Partial<RecentSale> = {}): RecentSale => ({
	date: "2026-09-18",
	agentName: "Ramon Dizon",
	planLabel: "PRULink Assurance",
	cases: 1,
	api: 36_000,
	...over,
});

const FIRST: RecentSalesPage = {
	rows: [
		sale({ date: "2026-09-18", agentName: "Ramon Dizon" }),
		sale({
			date: "2026-09-12",
			agentName: "Liza Santos",
			planLabel: "PRUHealth",
		}),
		sale({
			date: "2026-09-03",
			agentName: "Ana Cruz",
			cases: -1,
			api: -24_500,
		}),
	],
	next: { date: "2026-09-03", row: 41 },
};

const bodyRows = () =>
	within(screen.getByRole("table", { name: "Issued sales" }))
		.getAllByRole("row")
		.slice(1);

const loadMore = () =>
	screen.getByRole("button", { name: /Load more|Loading/ });

function mount(
	recentSales: RecentSalesPage,
	onLoadMore: () => Promise<void> = vi.fn(async () => {}),
) {
	render(<RecentSales onLoadMore={onLoadMore} recentSales={recentSales} />);
	return onLoadMore;
}

describe("RecentSales", () => {
	it("draws the rows in the order given, newest first", () => {
		mount(FIRST);

		expect(
			screen.getByRole("heading", { level: 2, name: "Issued sales" }),
		).toBeVisible();
		expect(bodyRows().map((row) => row.textContent)).toEqual([
			"18 Sep 2026Ramon DizonPRULink Assurance1₱36,000.00",
			"12 Sep 2026Liza SantosPRUHealth1₱36,000.00",
			"3 Sep 2026Ana CruzPRULink Assurance-1-₱24,500.00",
		]);
	});

	it("offers Load more while a next page exists", () => {
		mount(FIRST);
		expect(loadMore()).toHaveTextContent("Load more");
	});

	it("drops Load more on the last page", () => {
		mount({ ...FIRST, next: null });
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("says so in one line when nothing has been issued", () => {
		mount({ rows: [], next: null });
		expect(screen.queryByRole("table")).toBeNull();
		expect(screen.getByText("No issued sales yet.")).toBeVisible();
	});

	it("holds the button while a page is on its way, then lets it go", async () => {
		const user = userEvent.setup();
		let finish = () => {};
		const onLoadMore = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				}),
		);
		mount(FIRST, onLoadMore);

		await user.click(loadMore());
		expect(loadMore()).toHaveTextContent("Loading…");
		expect(loadMore()).toHaveAttribute("aria-disabled", "true");
		// a second press on the held button asks for nothing more
		await user.click(loadMore());
		expect(onLoadMore).toHaveBeenCalledTimes(1);
		// the press keeps its place: a disabled button would have dropped focus to the body
		expect(loadMore()).toHaveFocus();

		finish();
		await vi.waitFor(() => expect(loadMore()).toHaveTextContent("Load more"));
		expect(loadMore()).not.toHaveAttribute("aria-disabled", "true");
	});

	it("reports a failed read at the button and keeps the list", async () => {
		const user = userEvent.setup();
		mount(
			FIRST,
			vi.fn(async () => {
				throw new Error("offline");
			}),
		);

		await user.click(loadMore());

		const refusal = await screen.findByText(LOAD_MORE_FAILED);
		expect(screen.getByRole("alert")).toContainElement(refusal);
		expect(loadMore()).toHaveAccessibleDescription(LOAD_MORE_FAILED);
		expect(loadMore()).toHaveFocus();
		expect(bodyRows()).toHaveLength(3);
	});

	it("clears the refusal on the next press", async () => {
		const user = userEvent.setup();
		const onLoadMore = vi
			.fn<() => Promise<void>>()
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce(undefined);
		mount(FIRST, onLoadMore);

		await user.click(loadMore());
		await screen.findByText(LOAD_MORE_FAILED);
		await user.click(loadMore());

		await vi.waitFor(() =>
			expect(screen.queryByText(LOAD_MORE_FAILED)).toBeNull(),
		);
	});

	it("hands focus to the first row a page brought, even once the button is gone", async () => {
		const user = userEvent.setup();
		const last = sale({ date: "2026-08-29", agentName: "Joy Reyes" });
		function Harness() {
			const [page, setPage] = useState(FIRST);
			return (
				<RecentSales
					onLoadMore={async () =>
						setPage({ rows: [...page.rows, last], next: null })
					}
					recentSales={page}
				/>
			);
		}
		render(<Harness />);

		await user.click(loadMore());

		await vi.waitFor(() => expect(bodyRows()[3]).toHaveFocus());
		expect(screen.queryByRole("button")).toBeNull();
	});
});
