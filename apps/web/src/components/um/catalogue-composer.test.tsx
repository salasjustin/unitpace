// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerCategory } from "@/activity/compose-catalogue.server";
import {
	CatalogueComposer,
	type CatalogueComposerProps,
} from "./catalogue-composer";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const catalogue: ComposerCategory[] = [
	{
		id: "adv",
		name: "Advertisement",
		activityCount: 2,
		activities: [
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				loggedCount: 4,
				axes: [
					{
						axis: "where",
						variants: [{ id: "fb-wall", name: "FB wall", defaultPoints: null }],
					},
					{
						axis: "what for",
						variants: [{ id: "brand", name: "branding", defaultPoints: null }],
					},
				],
			},
			{
				id: "booth",
				name: "Booth",
				recordedBy: "unit",
				defaultPoints: null,
				loggedCount: 0,
				axes: [
					{
						axis: null,
						variants: [{ id: "table", name: "table top", defaultPoints: null }],
					},
				],
			},
		],
	},
	{ id: "prod", name: "Productivity", activityCount: 0, activities: [] },
	{
		id: "sem",
		name: "Seminar",
		activityCount: 1,
		activities: [
			{
				id: "lunch",
				name: "Lunch seminar",
				recordedBy: "unit",
				defaultPoints: null,
				loggedCount: 0,
				axes: [],
			},
		],
	},
];

function mount(over: Partial<CatalogueComposerProps> = {}) {
	const props: CatalogueComposerProps = {
		categories: catalogue,
		onAddCategory: vi.fn(async () => ({ ok: true, id: "new" }) as const),
		onAddActivity: vi.fn(async () => ({ ok: true, id: "new" }) as const),
		onRenameActivity: vi.fn(async () => ({ ok: true }) as const),
		onDeleteActivity: vi.fn(async () => ({ ok: true }) as const),
		onAddVariant: vi.fn(async () => ({ ok: true, id: "new" }) as const),
		...over,
	};
	const view = render(<CatalogueComposer {...props} />);
	return {
		...props,
		user: userEvent.setup(),
		refresh: (categories: ComposerCategory[]) =>
			view.rerender(<CatalogueComposer {...props} categories={categories} />),
	};
}

type User = ReturnType<typeof userEvent.setup>;

const chip = (name: string) => screen.getByRole("radio", { name });

const pick = async (user: User, name: string) => user.click(chip(name));

/** each listed row as its activity name and the category it shows */
const rows = () =>
	within(screen.getByRole("region", { name: /activities$/ }))
		.queryAllByRole("listitem")
		.map((row) => {
			const [name, category] = Array.from(
				row.children,
				(cell) => cell.firstChild?.textContent ?? cell.textContent,
			);
			return [name, category];
		});

describe("CatalogueComposer, the list", () => {
	it("lists every activity on All, each with its category", () => {
		mount();
		expect(chip("All")).toBeChecked();
		expect(rows()).toEqual([
			["Post", "Advertisement"],
			["Booth", "Advertisement"],
			["Lunch seminar", "Seminar"],
		]);
	});

	it("chips All first, then the unit's own categories in its order, no funnel among them", () => {
		mount();
		expect(
			screen.getAllByRole("radio").map((each) => each.textContent),
		).toEqual(["All", "Advertisement", "Productivity", "Seminar"]);
	});

	it("narrows to the chip she picks, and widens again on All", async () => {
		const { user } = mount();
		await pick(user, "Seminar");
		expect(rows()).toEqual([["Lunch seminar", "Seminar"]]);

		await pick(user, "All");
		expect(rows()).toHaveLength(3);
	});

	it("stays on the picked chip when she presses it again", async () => {
		const { user } = mount();
		await pick(user, "Seminar");
		await pick(user, "Seminar");
		expect(chip("Seminar")).toBeChecked();
	});

	it("says a picked category with no activities holds none yet", async () => {
		const { user } = mount();
		await pick(user, "Productivity");
		expect(
			screen.getByText("No activities in Productivity yet."),
		).toBeInTheDocument();
	});

	it("says a unit with nothing composed has no activities yet, and offers only adding one", () => {
		mount({ categories: [] });
		expect(screen.getByText("No activities yet.")).toBeInTheDocument();
		expect(screen.queryAllByRole("radio")).toEqual([]);
		expect(
			screen.getAllByRole("button").map((press) => press.textContent),
		).toEqual(["Add activity"]);
	});

	it("leads nowhere else: the occupation sweep is not reached from here", () => {
		mount();
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});

	it("shows the section below, whichever chip is picked", async () => {
		const { user } = mount({
			below: (
				<section aria-label="Unit events">
					<h2>Unit events</h2>
				</section>
			),
		});
		expect(
			screen.getByRole("region", { name: "Unit events" }),
		).toBeInTheDocument();
		await pick(user, "Advertisement");
		expect(
			screen.getByRole("region", { name: "Unit events" }),
		).toBeInTheDocument();
	});
});

describe("CatalogueComposer, a category", () => {
	const categoriesLink: CatalogueComposerProps["categoriesLink"] = ({
		className,
		children,
	}) => (
		<a className={className} href="/activities/categories">
			{children}
		</a>
	);

	it("has no add of its own on the chip row: a category is named while adding an activity", () => {
		mount();
		expect(
			screen.queryByRole("button", { name: /Add category/ }),
		).not.toBeInTheDocument();
	});

	it("ends the chips with a link on to the categories page", () => {
		mount({ categoriesLink });
		expect(
			screen.getByRole("link", { name: "Edit categories" }),
		).toHaveAttribute("href", "/activities/categories");
	});

	it("draws no such link when the caller supplies none", () => {
		mount();
		expect(
			screen.queryByRole("link", { name: "Edit categories" }),
		).not.toBeInTheDocument();
	});

	it("offers no rename or delete on the chip row, even with a category picked", async () => {
		const { user } = mount({ categoriesLink });
		await pick(user, "Advertisement");
		expect(
			screen.queryByRole("button", { name: "Rename" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Delete" }),
		).not.toBeInTheDocument();
	});
});

describe("CatalogueComposer, adding an activity", () => {
	const fillAndSave = async (user: User) => {
		await user.type(screen.getByLabelText("Activity"), "Radio spot");
		await user.click(screen.getByRole("radio", { name: "The unit" }));
		await user.click(screen.getByRole("button", { name: "Add activity" }));
	};

	it("asks for a category from All before it saves", async () => {
		const { user, onAddActivity } = mount();
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		expect(
			screen.getByRole("combobox", { name: "Category" }),
		).toHaveTextContent("Choose a category");
		await fillAndSave(user);

		expect(await screen.findByText("Pick a category")).toBeInTheDocument();
		expect(onAddActivity).not.toHaveBeenCalled();

		await user.click(screen.getByRole("combobox", { name: "Category" }));
		await user.click(await screen.findByRole("option", { name: "Seminar" }));
		await user.click(screen.getByRole("button", { name: "Add activity" }));

		expect(onAddActivity).toHaveBeenCalledExactlyOnceWith({
			categoryId: "sem",
			name: "Radio spot",
			recordedBy: "unit",
		});
	});

	it("presets the picked chip's category, and sends its id", async () => {
		const { user, onAddActivity } = mount();
		await pick(user, "Advertisement");
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		expect(
			screen.getByRole("combobox", { name: "Category" }),
		).toHaveTextContent("Advertisement");
		await fillAndSave(user);

		expect(onAddActivity).toHaveBeenCalledExactlyOnceWith({
			categoryId: "adv",
			name: "Radio spot",
			recordedBy: "unit",
		});
		expect(toasted).toHaveBeenCalledExactlyOnceWith("“Radio spot” added.");
	});

	it("asks who logs it rather than defaulting it", async () => {
		const { user, onAddActivity } = mount();
		await pick(user, "Advertisement");
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await user.type(screen.getByLabelText("Activity"), "Radio spot");
		await user.click(screen.getByRole("button", { name: "Add activity" }));

		expect(await screen.findByText("Say who logs it")).toBeInTheDocument();
		expect(onAddActivity).not.toHaveBeenCalled();
	});

	it("names the activity already holding the name", async () => {
		const { user } = mount({
			onAddActivity: vi.fn(
				async () =>
					({
						ok: false,
						reason: "duplicate_name",
						held: { id: "booth", name: "Booth" },
					}) as const,
			),
		});
		await pick(user, "Advertisement");
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await fillAndSave(user);

		expect(
			await screen.findByText("“Booth” already has that name."),
		).toBeInTheDocument();
	});
});

describe("CatalogueComposer, adding an activity in a new category", () => {
	const pickNew = async (user: User) => {
		await user.click(screen.getByRole("combobox", { name: "Category" }));
		await user.click(
			await screen.findByRole("option", { name: "New category…" }),
		);
	};

	const fillAndSave = async (user: User, category = "Phone") => {
		if (category !== "") {
			await user.type(screen.getByLabelText("Category name"), category);
		}
		await user.type(screen.getByLabelText("Activity"), "Radio spot");
		await user.click(screen.getByRole("radio", { name: "The unit" }));
		await user.click(screen.getByRole("button", { name: "Add activity" }));
	};

	const created = () => vi.fn(async () => ({ ok: true, id: "phone" }) as const);

	it("offers it last, and asks for its name only once it is picked", async () => {
		const { user } = mount();
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		expect(screen.queryByLabelText("Category name")).not.toBeInTheDocument();

		await user.click(screen.getByRole("combobox", { name: "Category" }));
		const options = await screen.findAllByRole("option");
		expect(options.map((option) => option.textContent)).toEqual([
			"Advertisement",
			"Productivity",
			"Seminar",
			"New category…",
		]);
		await user.click(options[3] as HTMLElement);
		expect(screen.getByLabelText("Category name")).toBeInTheDocument();
	});

	it("refuses a save with the name left blank, and writes nothing", async () => {
		const { user, onAddCategory, onAddActivity } = mount();
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await pickNew(user);
		await fillAndSave(user, "");

		expect(screen.getByLabelText("Category name")).toHaveAccessibleDescription(
			"Enter a name",
		);
		expect(onAddCategory).not.toHaveBeenCalled();
		expect(onAddActivity).not.toHaveBeenCalled();
	});

	it("creates the category, then the activity in it by the new id", async () => {
		const onAddCategory = created();
		const { user, onAddActivity } = mount({ onAddCategory });
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await pickNew(user);
		await fillAndSave(user);

		expect(onAddCategory).toHaveBeenCalledExactlyOnceWith({ name: "Phone" });
		expect(onAddActivity).toHaveBeenCalledExactlyOnceWith({
			categoryId: "phone",
			name: "Radio spot",
			recordedBy: "unit",
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"“Radio spot” added to “Phone”.",
		);
	});

	it("names the category already holding the name, and writes no activity", async () => {
		const { user, onAddActivity } = mount({
			onAddCategory: vi.fn(
				async () =>
					({
						ok: false,
						reason: "duplicate_name",
						held: { id: "adv", name: "Advertisement" },
					}) as const,
			),
		});
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await pickNew(user);
		await fillAndSave(user, "advertisement");

		expect(screen.getByLabelText("Category name")).toHaveAccessibleDescription(
			"“Advertisement” already has that name.",
		);
		expect(screen.getByLabelText("Category name")).toHaveFocus();
		expect(onAddActivity).not.toHaveBeenCalled();
	});

	it("keeps a category it made when the activity is refused, and does not make it twice", async () => {
		const onAddCategory = created();
		const onAddActivity = vi
			.fn<CatalogueComposerProps["onAddActivity"]>()
			.mockResolvedValueOnce({
				ok: false,
				reason: "duplicate_name",
				held: { id: "booth", name: "Booth" },
			})
			.mockResolvedValueOnce({ ok: true, id: "new" });
		const { user } = mount({ onAddCategory, onAddActivity });
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await pickNew(user);
		await fillAndSave(user);

		expect(
			await screen.findByText("“Booth” already has that name."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("combobox", { name: "Category" }),
		).toHaveTextContent("Phone");
		expect(screen.queryByLabelText("Category name")).not.toBeInTheDocument();
		expect(toasted).not.toHaveBeenCalled();

		await user.clear(screen.getByLabelText("Activity"));
		await user.type(screen.getByLabelText("Activity"), "Radio slot");
		await user.click(screen.getByRole("button", { name: "Add activity" }));

		expect(onAddCategory).toHaveBeenCalledOnce();
		expect(onAddActivity).toHaveBeenLastCalledWith({
			categoryId: "phone",
			name: "Radio slot",
			recordedBy: "unit",
		});
		// the category was made on the refused press, and the toast still names it
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"“Radio slot” added to “Phone”.",
		);
	});

	it("leaves the list on the chip it was on", async () => {
		const { user } = mount({ onAddCategory: created() });
		await pick(user, "Seminar");
		await user.click(screen.getByRole("button", { name: "Add activity" }));
		await pickNew(user);
		await fillAndSave(user);

		expect(chip("Seminar")).toBeChecked();
	});

	it("returns focus to Add activity after creating the first category and activity", async () => {
		const onAddCategory = created();
		let saved: () => void = () => {};
		const pending = new Promise<void>((resolve) => {
			saved = resolve;
		});
		const { user, onAddActivity, refresh } = mount({
			categories: [],
			onAddCategory,
			onAddActivity: vi.fn(async () => {
				await pending;
				return { ok: true, id: "radio" } as const;
			}),
		});
		await user.tab();
		await user.keyboard("{Enter}");
		expect(
			screen.getByRole("combobox", { name: "Category" }),
		).toHaveTextContent("New category…");

		await user.click(screen.getByRole("combobox", { name: "Category" }));
		expect(
			(await screen.findAllByRole("option")).map(
				(option) => option.textContent,
			),
		).toEqual(["New category…"]);
		await user.keyboard("{Escape}");

		await fillAndSave(user);
		expect(onAddCategory).toHaveBeenCalledExactlyOnceWith({ name: "Phone" });
		expect(onAddActivity).toHaveBeenCalledExactlyOnceWith({
			categoryId: "phone",
			name: "Radio spot",
			recordedBy: "unit",
		});
		refresh([{ id: "phone", name: "Phone", activityCount: 0, activities: [] }]);
		await act(async () => saved());
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add activity" })).toHaveFocus();
	});
});

describe("CatalogueComposer, an activity", () => {
	it("shows who logs it as a value, with no control beside it", () => {
		mount();
		const row = within(screen.getByText("Booth").closest("li") as HTMLElement);

		expect(row.getByText("the unit logs it")).toBeInTheDocument();
		expect(
			row.getAllByRole("button").map((press) => press.textContent),
		).toEqual(["variant", "Edit"]);
	});

	it("groups its variants under the question each answers", () => {
		mount();
		expect(screen.getByText("where")).toBeInTheDocument();
		expect(screen.getByText("FB wall")).toBeInTheDocument();
		expect(screen.getByText("what for")).toBeInTheDocument();
	});
});

const edit = async (user: User, activity: string) => {
	await user.click(screen.getByRole("button", { name: `Edit ${activity}` }));
	return within(screen.getByRole("dialog", { name: `Edit ${activity}` }));
};

const withVariants = (
	over: Partial<CatalogueComposerProps> = {},
): Partial<CatalogueComposerProps> => ({
	onRenameVariant: vi.fn(async () => ({ ok: true }) as const),
	onDeleteVariant: vi.fn(async () => ({ ok: true }) as const),
	...over,
});

describe("CatalogueComposer, editing an activity", () => {
	it("renames it from the box it opens on", async () => {
		const { user, onRenameActivity } = mount();
		const dialog = await edit(user, "Post");
		expect(dialog.getByLabelText("Name")).toHaveValue("Post");
		await user.clear(dialog.getByLabelText("Name"));
		await user.type(dialog.getByLabelText("Name"), "Posted");
		await user.click(dialog.getByRole("button", { name: "Save" }));

		expect(onRenameActivity).toHaveBeenCalledExactlyOnceWith({
			activityTypeId: "post",
			name: "Posted",
		});
	});

	it("refuses a blank name, and writes nothing", async () => {
		const { user, onRenameActivity } = mount();
		const dialog = await edit(user, "Post");
		await user.clear(dialog.getByLabelText("Name"));
		await user.click(dialog.getByRole("button", { name: "Save" }));

		expect(await dialog.findByText("Enter a name")).toBeInTheDocument();
		expect(onRenameActivity).not.toHaveBeenCalled();
	});

	it("lists its variants under the question each answers", async () => {
		const { user } = mount(withVariants());
		const dialog = await edit(user, "Post");

		expect(dialog.getByRole("list", { name: "where" })).toContainElement(
			dialog.getByRole("textbox", { name: "FB wall" }),
		);
		expect(dialog.getByRole("list", { name: "what for" })).toContainElement(
			dialog.getByRole("textbox", { name: "branding" }),
		);
	});

	it("lists a variant on no question plainly", async () => {
		const { user } = mount(withVariants());
		const dialog = await edit(user, "Booth");

		expect(dialog.getByRole("textbox", { name: "table top" })).toHaveValue(
			"table top",
		);
		expect(dialog.getAllByRole("list")).toHaveLength(1);
		expect(dialog.getByRole("list")).not.toHaveAccessibleName();
	});

	it("draws no variants section on an activity with none", async () => {
		const { user } = mount(withVariants());
		const dialog = await edit(user, "Lunch seminar");

		expect(dialog.queryByText("Variants")).not.toBeInTheDocument();
		expect(dialog.getAllByRole("textbox")).toHaveLength(1);
	});

	it("renames a variant in place", async () => {
		const over = withVariants();
		const { user } = mount(over);
		const dialog = await edit(user, "Post");
		const box = dialog.getByRole("textbox", { name: "FB wall" });
		await user.clear(box);
		await user.type(box, "FB page");
		await user.click(dialog.getByRole("button", { name: "Save FB wall" }));

		expect(over.onRenameVariant).toHaveBeenCalledExactlyOnceWith({
			variantId: "fb-wall",
			name: "FB page",
		});
		expect(
			await dialog.findByRole("button", { name: "Saved FB wall" }),
		).toBeInTheDocument();
	});

	it("names the variant already holding the name, at its box", async () => {
		const { user } = mount(
			withVariants({
				onRenameVariant: vi.fn(
					async () =>
						({
							ok: false,
							reason: "duplicate_name",
							held: { id: "brand", name: "branding" },
						}) as const,
				),
			}),
		);
		const dialog = await edit(user, "Post");
		const box = dialog.getByRole("textbox", { name: "FB wall" });
		await user.clear(box);
		await user.type(box, "Branding");
		await user.click(dialog.getByRole("button", { name: "Save FB wall" }));

		expect(
			await dialog.findByText("“branding” already has that name."),
		).toBeInTheDocument();
		expect(box).toHaveAttribute("aria-invalid", "true");
	});

	it("deletes a variant once confirmed", async () => {
		const over = withVariants();
		const { user } = mount(over);
		const dialog = await edit(user, "Post");
		await user.click(dialog.getByRole("button", { name: "Delete FB wall" }));
		expect(over.onDeleteVariant).not.toHaveBeenCalled();
		const confirm = screen.getByRole("dialog", { name: "Delete “FB wall”?" });
		await user.click(
			within(confirm).getByRole("button", { name: "Delete variant" }),
		);

		expect(over.onDeleteVariant).toHaveBeenCalledExactlyOnceWith({
			variantId: "fb-wall",
		});
	});

	it("draws a refused variant delete on that variant, at its press", async () => {
		const { user } = mount(
			withVariants({
				onDeleteVariant: vi.fn(
					async () =>
						({ ok: false, reason: "variant_in_use", loggedCount: 3 }) as const,
				),
			}),
		);
		const dialog = await edit(user, "Post");
		await user.click(dialog.getByRole("button", { name: "Delete FB wall" }));
		await user.click(
			within(
				screen.getByRole("dialog", { name: "Delete “FB wall”?" }),
			).getByRole("button", { name: "Delete variant" }),
		);

		const message = await dialog.findByText(
			"Logged 3 times, so it can’t be deleted.",
		);
		const row = dialog
			.getByRole("textbox", { name: "FB wall" })
			.closest("li") as HTMLElement;
		expect(row).toContainElement(message);
		expect(
			dialog.getByRole("button", { name: "Delete FB wall" }),
		).toHaveAccessibleDescription("Logged 3 times, so it can’t be deleted.");
		expect(
			screen.queryByRole("dialog", { name: "Delete “FB wall”?" }),
		).not.toBeInTheDocument();
	});

	it("shows the variant names as plain text when the caller wires neither write", async () => {
		const { user } = mount();
		const dialog = await edit(user, "Post");

		expect(dialog.getByText("FB wall")).toBeInTheDocument();
		expect(dialog.getAllByRole("textbox")).toHaveLength(1);
		expect(
			dialog.queryByRole("button", { name: "Delete FB wall" }),
		).not.toBeInTheDocument();
	});

	it("refuses an activity delete with the events logged against it, and offers no move", async () => {
		const { user } = mount({
			onDeleteActivity: vi.fn(
				async () =>
					({ ok: false, reason: "activity_in_use", loggedCount: 4 }) as const,
			),
		});
		const dialog = await edit(user, "Post");
		await user.click(dialog.getByRole("button", { name: "Delete activity" }));
		await user.click(
			within(screen.getByRole("dialog", { name: "Delete “Post”?" })).getByRole(
				"button",
				{ name: "Delete activity" },
			),
		);

		expect(
			await screen.findByText("4 events are logged against it, so it stays."),
		).toBeInTheDocument();
		expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
	});

	it("deletes one nothing is logged against, and closes", async () => {
		const { user, onDeleteActivity } = mount();
		const dialog = await edit(user, "Booth");
		await user.click(dialog.getByRole("button", { name: "Delete activity" }));
		await user.click(
			within(screen.getByRole("dialog", { name: "Delete “Booth”?" })).getByRole(
				"button",
				{ name: "Delete activity" },
			),
		);

		expect(onDeleteActivity).toHaveBeenCalledExactlyOnceWith({
			activityTypeId: "booth",
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});

describe("CatalogueComposer, a variant", () => {
	it("opens its form from the dashed pill under the variants", async () => {
		const { user } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add a variant to Post" }),
		);
		expect(
			screen.getByRole("dialog", { name: "Add a variant to Post" }),
		).toBeInTheDocument();
	});

	it("sends no question at all when the box is left blank", async () => {
		const { user, onAddVariant } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add a variant to Booth" }),
		);
		await user.type(screen.getByLabelText("Variant"), "Finsem");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(onAddVariant).toHaveBeenCalledExactlyOnceWith({
			activityTypeId: "booth",
			name: "Finsem",
			axis: undefined,
		});
		expect(toasted).toHaveBeenCalledExactlyOnceWith(
			"“Finsem” added to “Booth”.",
		);
	});

	it("carries the question she named", async () => {
		const { user, onAddVariant } = mount();
		await user.click(
			screen.getByRole("button", { name: "Add a variant to Post" }),
		);
		await user.type(screen.getByLabelText("Variant"), "MyDay");
		await user.type(screen.getByLabelText(/Question it answers/), "where");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(onAddVariant).toHaveBeenCalledExactlyOnceWith({
			activityTypeId: "post",
			name: "MyDay",
			axis: "where",
		});
	});

	it("names the variant already holding the name on that question", async () => {
		const { user } = mount({
			onAddVariant: vi.fn(
				async () =>
					({
						ok: false,
						reason: "duplicate_name",
						held: { id: "fb-wall", name: "FB wall" },
					}) as const,
			),
		});
		await user.click(
			screen.getByRole("button", { name: "Add a variant to Post" }),
		);
		await user.type(screen.getByLabelText("Variant"), "fb wall");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(
			await screen.findByText("“FB wall” already has that name."),
		).toBeInTheDocument();
	});
});
