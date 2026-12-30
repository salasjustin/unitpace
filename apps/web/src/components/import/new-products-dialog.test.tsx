// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { newProduct } from "./fixtures";
import {
	NewProductsDialog,
	type NewProductsDialogProps,
} from "./new-products-dialog";

const ELITE = newProduct();
const LINK = newProduct({
	contractTypeCode: "RLK",
	fullName: "PRULINK ASSURANCE ACCOUNT PLUS",
	rowsInPull: 1,
});
const SHIELD = newProduct({
	contractTypeCode: "RSH",
	fullName: "PRUSHIELD",
	rowsInPull: 4,
});

function renderDialog(over: Partial<NewProductsDialogProps> = {}) {
	const props: NewProductsDialogProps = {
		open: true,
		onOpenChange: vi.fn(),
		products: [ELITE],
		sources: ["NAP.xlsx"],
		...over,
	};
	return { ...props, ...render(<NewProductsDialog {...props} />) };
}

describe("NewProductsDialog", () => {
	it("heads the list with its count, taking the verb along with it", () => {
		const one = renderDialog();
		expect(
			screen.getByText("1 product will be added to Plans"),
		).toBeInTheDocument();
		one.unmount();

		renderDialog({ products: [ELITE, LINK, SHIELD] });
		expect(
			screen.getByText("3 products will be added to Plans"),
		).toBeInTheDocument();
	});

	it("lists every row it was handed, by code and by name", () => {
		renderDialog({ products: [ELITE, LINK, SHIELD] });
		const list = screen.getByRole("table", {
			name: "Products that will be added to Plans",
		});

		expect(
			within(list)
				.getAllByRole("columnheader")
				.map((head) => head.textContent),
		).toEqual(["Product code", "Plan", "Rows"]);
		// the head row, then one per product
		expect(within(list).getAllByRole("row")).toHaveLength(4);
		for (const product of [ELITE, LINK, SHIELD]) {
			expect(
				within(list).getByText(product.contractTypeCode),
			).toBeInTheDocument();
			expect(within(list).getByText(product.fullName)).toBeInTheDocument();
		}
	});

	it("counts a product's rows in this pull, one as readably as eleven", () => {
		renderDialog({ products: [ELITE, LINK] });

		expect(screen.getByText("11 in this pull")).toBeInTheDocument();
		expect(screen.getByText("1 in this pull")).toBeInTheDocument();
	});

	it("names the staged file the rows were read off", () => {
		renderDialog({ products: [ELITE, LINK] });

		expect(screen.getByText("Read from NAP.xlsx")).toBeInTheDocument();
	});

	it("offers nothing to press but the way out", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderDialog({ products: [ELITE, LINK] });
		const dialog = screen.getByRole("dialog");

		expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
		// the footer's way out and the vendored content's own close, and nothing else
		const presses = within(dialog).getAllByRole("button");
		expect(presses.map((press) => press.textContent)).toEqual([
			"Close",
			"Close",
		]);

		await user.click(presses[0] as HTMLElement);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});
