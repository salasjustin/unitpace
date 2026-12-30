// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ComposerCategory } from "@/activity/compose-catalogue.server";
import { CategoryManager, type CategoryManagerProps } from "./category-manager";

// the toast is asserted against the module: a Toaster mounted here would be a second one
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const categories: ComposerCategory[] = [
	{
		id: "adv",
		name: "Advertisement",
		activityCount: 2,
		// the rows read the count, not the activities themselves
		activities: [],
	},
	{ id: "prod", name: "Productivity", activityCount: 0, activities: [] },
	{ id: "sem", name: "Seminar", activityCount: 1, activities: [] },
];

function mount(over: Partial<CategoryManagerProps> = {}) {
	const props: CategoryManagerProps = {
		categories,
		backLink: <a href="/activities">Activities</a>,
		onRenameCategory: vi.fn(async () => ({ ok: true }) as const),
		onDeleteCategory: vi.fn(
			async () => ({ ok: true, movedActivityCount: 0 }) as const,
		),
		...over,
	};
	render(<CategoryManager {...props} />);
	return { ...props, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

const rows = () =>
	within(screen.getByRole("list", { name: "Categories" })).getAllByRole(
		"listitem",
	);

const rowOf = (name: string) => {
	const row = rows().find((each) => each.textContent?.startsWith(name));
	if (!row) throw new Error(`no row for ${name}`);
	return row;
};

const moveTo = async (user: User, name: string) => {
	await user.click(
		screen.getByRole("combobox", { name: "Where its activities go" }),
	);
	await user.click(await screen.findByRole("option", { name }));
};

describe("CategoryManager, the page", () => {
	it("heads itself with the trail alone: Categories is its one heading", () => {
		mount();
		const trail = screen.getByRole("navigation", { name: "breadcrumb" });
		expect(
			within(trail).getByRole("link", { name: "Activities" }),
		).toHaveAttribute("href", "/activities");
		expect(screen.getAllByRole("heading")).toEqual([
			within(trail).getByRole("heading", { level: 1, name: "Categories" }),
		]);
	});

	it("rows every category in the unit's order, each with its count", () => {
		mount();
		expect(rows().map((row) => row.textContent)).toEqual([
			"Advertisement2 activitiesRenameDelete",
			"ProductivityNo activitiesRenameDelete",
			"Seminar1 activityRenameDelete",
		]);
	});

	it("names each row's presses for the category they act on", () => {
		mount();
		const row = rowOf("Seminar");
		expect(
			within(row).getByRole("button", { name: "Rename Seminar" }),
		).toBeInTheDocument();
		expect(
			within(row).getByRole("button", { name: "Delete Seminar" }),
		).toHaveAttribute("data-variant", "destructive");
	});

	it("says a unit with none has no categories yet, and offers no add", () => {
		mount({ categories: [] });
		expect(screen.getByText("No categories yet.")).toBeInTheDocument();
		expect(
			screen.queryByRole("list", { name: "Categories" }),
		).not.toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});
});

describe("CategoryManager, renaming", () => {
	it("opens on the current name and saves the new one", async () => {
		const { user, onRenameCategory } = mount();
		await user.click(
			screen.getByRole("button", { name: "Rename Advertisement" }),
		);
		expect(screen.getByLabelText("Name")).toHaveValue("Advertisement");
		await user.clear(screen.getByLabelText("Name"));
		await user.type(screen.getByLabelText("Name"), "Ads");
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(onRenameCategory).toHaveBeenCalledExactlyOnceWith({
			categoryId: "adv",
			name: "Ads",
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("names the category already holding the name, and stays open", async () => {
		const { user } = mount({
			onRenameCategory: vi.fn(
				async () =>
					({
						ok: false,
						reason: "duplicate_name",
						held: { id: "sem", name: "Seminar" },
					}) as const,
			),
		});
		await user.click(
			screen.getByRole("button", { name: "Rename Advertisement" }),
		);
		await user.clear(screen.getByLabelText("Name"));
		await user.type(screen.getByLabelText("Name"), "seminar");
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(
			await screen.findByText("“Seminar” already has that name."),
		).toBeInTheDocument();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});
});

describe("CategoryManager, deleting one holding nothing", () => {
	it("confirms first, then deletes with nothing to move", async () => {
		const { user, onDeleteCategory } = mount();
		await user.click(
			screen.getByRole("button", { name: "Delete Productivity" }),
		);
		expect(onDeleteCategory).not.toHaveBeenCalled();
		const dialog = screen.getByRole("dialog", {
			name: "Delete “Productivity”?",
		});
		expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();

		await user.click(
			within(dialog).getByRole("button", { name: "Delete category" }),
		);
		expect(onDeleteCategory).toHaveBeenCalledExactlyOnceWith({
			categoryId: "prod",
			moveTo: undefined,
		});
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("deletes nothing when she cancels", async () => {
		const { user, onDeleteCategory } = mount();
		await user.click(
			screen.getByRole("button", { name: "Delete Productivity" }),
		);
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onDeleteCategory).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});

describe("CategoryManager, deleting one in use", () => {
	it("names the count and asks where they go before it will delete", async () => {
		const { user, onDeleteCategory } = mount();
		await user.click(
			screen.getByRole("button", { name: "Delete Advertisement" }),
		);
		expect(
			screen.getByText("It holds 2 activities. Pick where they go."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Delete and move" }));
		expect(onDeleteCategory).not.toHaveBeenCalled();
		const destination = screen.getByRole("combobox", {
			name: "Where its activities go",
		});
		expect(destination).toHaveAttribute("aria-invalid", "true");
		expect(destination).toHaveAccessibleDescription("Pick a category.");
		expect(destination).toHaveFocus();
	});

	it("offers only the other categories, and carries the one she picks", async () => {
		const { toast } = await import("sonner");
		const onDeleteCategory = vi.fn(
			async () => ({ ok: true, movedActivityCount: 2 }) as const,
		);
		const { user } = mount({ onDeleteCategory });
		await user.click(
			screen.getByRole("button", { name: "Delete Advertisement" }),
		);
		await user.click(
			screen.getByRole("combobox", { name: "Where its activities go" }),
		);
		expect(
			(await screen.findAllByRole("option")).map((each) => each.textContent),
		).toEqual(["Productivity", "Seminar"]);
		await user.click(screen.getByRole("option", { name: "Productivity" }));
		await user.click(screen.getByRole("button", { name: "Delete and move" }));

		expect(onDeleteCategory).toHaveBeenCalledExactlyOnceWith({
			categoryId: "adv",
			moveTo: "prod",
		});
		expect(toast.success).toHaveBeenCalledWith(
			"2 activities moved to Productivity.",
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("names both sides of a name the destination already holds, and stays open", async () => {
		const { user } = mount({
			onDeleteCategory: vi.fn<CategoryManagerProps["onDeleteCategory"]>(
				async () => ({
					ok: false,
					reason: "move_name_clash",
					clashes: [
						{
							id: "booth",
							name: "Booth",
							heldId: "booth-2",
							heldName: "booth",
						},
					],
				}),
			),
		});
		await user.click(
			screen.getByRole("button", { name: "Delete Advertisement" }),
		);
		await moveTo(user, "Productivity");
		await user.click(screen.getByRole("button", { name: "Delete and move" }));

		expect(
			await screen.findByText(
				"Rename one side first: “Booth” against “booth”.",
			),
		).toBeInTheDocument();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("asks where they go when the count was stale and the write finds activities", async () => {
		const onDeleteCategory = vi
			.fn<CategoryManagerProps["onDeleteCategory"]>()
			.mockResolvedValueOnce({
				ok: false,
				reason: "category_in_use",
				activityCount: 1,
			})
			.mockResolvedValueOnce({ ok: true, movedActivityCount: 1 });
		const { user } = mount({ onDeleteCategory });
		await user.click(
			screen.getByRole("button", { name: "Delete Productivity" }),
		);
		await user.click(screen.getByRole("button", { name: "Delete category" }));

		expect(
			await screen.findByText(
				"It holds 1 activity. Pick where it goes, then press Delete again.",
			),
		).toBeInTheDocument();
		await moveTo(user, "Seminar");
		await user.click(screen.getByRole("button", { name: "Delete and move" }));
		expect(onDeleteCategory).toHaveBeenLastCalledWith({
			categoryId: "prod",
			moveTo: "sem",
		});
	});

	it("holds the press when there is no other category to move them to", async () => {
		const { user, onDeleteCategory } = mount({
			categories: categories.slice(0, 1),
		});
		await user.click(
			screen.getByRole("button", { name: "Delete Advertisement" }),
		);
		expect(
			screen.getByText("No other category to move them to yet."),
		).toBeInTheDocument();
		const press = screen.getByRole("button", { name: "Delete and move" });
		expect(press).toHaveAttribute("aria-disabled", "true");
		await user.click(press);
		expect(onDeleteCategory).not.toHaveBeenCalled();
	});
});

/** the route's shape: a delete that lands re-reads before it answers, so the row is gone by then */
function mountLive() {
	const user = userEvent.setup();
	function Live() {
		const [held, setHeld] = useState(
			categories.map((each) => ({ ...each, activityCount: 0 })),
		);
		return (
			<CategoryManager
				backLink={<a href="/activities">Activities</a>}
				categories={held}
				onDeleteCategory={async ({ categoryId }) => {
					act(() =>
						setHeld((was) => was.filter((each) => each.id !== categoryId)),
					);
					return { ok: true, movedActivityCount: 0 } as const;
				}}
				onRenameCategory={async () => ({ ok: true }) as const}
			/>
		);
	}
	render(<Live />);
	return user;
}

const deleteIt = async (user: User, name: string) => {
	await user.click(screen.getByRole("button", { name: `Delete ${name}` }));
	await user.click(screen.getByRole("button", { name: "Delete category" }));
};

describe("CategoryManager, where focus goes", () => {
	it("hands focus back to the row's press when a dialog closes", async () => {
		const { user } = mount();

		await user.click(screen.getByRole("button", { name: "Rename Seminar" }));
		await user.keyboard("{Escape}");
		expect(
			screen.getByRole("button", { name: "Rename Seminar" }),
		).toHaveFocus();

		await user.click(
			screen.getByRole("button", { name: "Delete Productivity" }),
		);
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(
			screen.getByRole("button", { name: "Delete Productivity" }),
		).toHaveFocus();
	});

	it("moves to the next row's first press after a delete", async () => {
		const user = mountLive();

		await deleteIt(user, "Productivity");

		expect(
			await screen.findByRole("button", { name: "Rename Seminar" }),
		).toHaveFocus();
	});

	it("moves to the row before when the deleted row was last", async () => {
		const user = mountLive();

		await deleteIt(user, "Seminar");

		expect(
			await screen.findByRole("button", { name: "Rename Productivity" }),
		).toHaveFocus();
	});

	it("moves to the page heading when the last category goes", async () => {
		const user = mountLive();

		await deleteIt(user, "Advertisement");
		await deleteIt(user, "Productivity");
		await deleteIt(user, "Seminar");

		await screen.findByText("No categories yet.");
		expect(
			screen.getByRole("heading", { level: 1, name: "Categories" }),
		).toHaveFocus();
	});
});
