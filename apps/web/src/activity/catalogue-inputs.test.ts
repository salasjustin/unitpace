import { describe, expect, it } from "vitest";
import {
	addVariantInput,
	createActivityInput,
	createCategoryInput,
	deleteVariantInput,
	renameVariantInput,
} from "./catalogue-inputs";

describe("createCategoryInput", () => {
	it("keeps the capitals the um typed and trims the box's whitespace", () => {
		expect(createCategoryInput.parse({ name: "  Advertisement " })).toEqual({
			name: "Advertisement",
		});
	});

	it("refuses a name that is only whitespace", () => {
		expect(createCategoryInput.safeParse({ name: "   " }).success).toBe(false);
	});
});

describe("addVariantInput", () => {
	it("leaves the axis out where the activity asks only one question", () => {
		expect(
			addVariantInput.parse({ activityTypeId: "booth", name: "Finsem" }),
		).toEqual({ activityTypeId: "booth", name: "Finsem" });
	});

	it("refuses a blank question, which the null axis already means", () => {
		expect(
			addVariantInput.safeParse({
				activityTypeId: "post",
				axis: "  ",
				name: "MyDay",
			}).success,
		).toBe(false);
	});
});

describe("createActivityInput", () => {
	it("takes the two recorders the um composes", () => {
		for (const recordedBy of ["agent", "unit"] as const) {
			expect(
				createActivityInput.parse({
					categoryId: "advertisement",
					name: "Post",
					recordedBy,
				}).recordedBy,
			).toBe(recordedBy);
		}
	});

	it("refuses a recorder no composed activity can have", () => {
		for (const recordedBy of ["client_move", "person", "import"]) {
			expect(
				createActivityInput.safeParse({
					categoryId: "advertisement",
					name: "Post",
					recordedBy,
				}).success,
			).toBe(false);
		}
	});
});

describe("renameVariantInput", () => {
	it("trims the new name and refuses a blank one", () => {
		expect(
			renameVariantInput.parse({ variantId: "myday", name: " My Day " }),
		).toEqual({ variantId: "myday", name: "My Day" });
		expect(
			renameVariantInput.safeParse({ variantId: "myday", name: "  " }).success,
		).toBe(false);
	});
});

describe("deleteVariantInput", () => {
	it("refuses a call naming no variant", () => {
		expect(deleteVariantInput.safeParse({}).success).toBe(false);
	});
});
