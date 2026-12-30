import { PencilIcon, PlusIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type ReactElement, type ReactNode, useId, useState } from "react";
import type * as z from "zod";
import type {
	addVariantInput,
	createActivityInput,
	createCategoryInput,
	deleteActivityInput,
	deleteVariantInput,
	renameActivityInput,
	renameVariantInput,
} from "@/activity/catalogue-inputs";
import type {
	AddVariantResult,
	ComposerActivity,
	ComposerCategory,
	CreateActivityResult,
	CreateCategoryResult,
	DeleteActivityResult,
	DeleteVariantResult,
	RenameActivityResult,
	RenameVariantResult,
} from "@/activity/compose-catalogue.server";
import { choicePill } from "@/components/form/choice-pill";
import { Button } from "@/components/ui/button";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import {
	AddActivityDialog,
	AddVariantDialog,
	EditActivityDialog,
	recordedByLine,
} from "./catalogue-dialogs";
import { refusalIn } from "./catalogue-refusals";

/** each write's payload, as its own validator spells it */
export type CategoryDraft = z.infer<typeof createCategoryInput>;
export type ActivityDraft = z.infer<typeof createActivityInput>;
export type ActivityRename = z.infer<typeof renameActivityInput>;
export type ActivityRemoval = z.infer<typeof deleteActivityInput>;
export type VariantDraft = z.infer<typeof addVariantInput>;
export type VariantRename = z.infer<typeof renameVariantInput>;
export type VariantRemoval = z.infer<typeof deleteVariantInput>;

export interface CatalogueComposerProps {
	/** the unit's whole catalogue in its own composed order; an empty category is still in it */
	categories: ComposerCategory[];
	onAddCategory: (values: CategoryDraft) => Promise<CreateCategoryResult>;
	onAddActivity: (values: ActivityDraft) => Promise<CreateActivityResult>;
	onRenameActivity: (values: ActivityRename) => Promise<RenameActivityResult>;
	onDeleteActivity: (values: ActivityRemoval) => Promise<DeleteActivityResult>;
	onAddVariant: (values: VariantDraft) => Promise<AddVariantResult>;
	/** left out, the edit dialog shows each variant name without a box to rename it in */
	onRenameVariant?: (values: VariantRename) => Promise<RenameVariantResult>;
	/** left out, the edit dialog offers no variant a delete */
	onDeleteVariant?: (values: VariantRemoval) => Promise<DeleteVariantResult>;
	/** the pencil at the end of the chips, on to the categories page: the route's own link element */
	categoriesLink?: (props: {
		className: string;
		children: ReactNode;
	}) => ReactElement;
	/** the screen's next section, under the list */
	below?: ReactNode;
	className?: string;
}

/** an activity as the list rows it: the category it sits in rides along */
interface ListedActivity {
	activity: ComposerActivity;
	categoryName: string;
}

/**
 * whichever form is open over the list; only one is, so each mounts on the row it opened on. the
 * edit dialog holds the id and reads the activity off each render, so a variant renamed or deleted
 * inside it shows as soon as the read lands
 */
type Opened =
	| { kind: "add-activity" }
	| { kind: "edit-activity"; activityId: string }
	| { kind: "add-variant"; activity: ComposerActivity };

const ALL = "all";

/**
 * the unit's catalogue, composed here (spec/product.md §Activities): every activity in one list,
 * narrowed to a category by the chips over it
 */
export function CatalogueComposer({
	categories,
	onAddCategory,
	onAddActivity,
	onRenameActivity,
	onDeleteActivity,
	onAddVariant,
	onRenameVariant,
	onDeleteVariant,
	categoriesLink,
	below,
	className,
}: CatalogueComposerProps) {
	const listId = useId();
	const [pickedId, setPickedId] = useState<string | null>(null);
	const [opened, setOpened] = useState<Opened | null>(null);
	const close = () => setOpened(null);
	useFocusReturn(opened !== null);

	// a category deleted elsewhere is simply no longer in the read, and the list widens to all
	const picked = categories.find((each) => each.id === pickedId);
	const listed: ListedActivity[] = (picked ? [picked] : categories).flatMap(
		(category) =>
			category.activities.map((activity) => ({
				activity,
				categoryName: category.name,
			})),
	);
	// gone from the read, as after its own delete, and the dialog has nothing left to edit
	const editing =
		opened?.kind === "edit-activity"
			? categories
					.flatMap((category) => category.activities)
					.find((activity) => activity.id === opened.activityId)
			: undefined;

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<h1 className="font-display text-h3">Activities</h1>

			{categories.length === 0 ? (
				<div className="flex flex-col gap-3">
					<Button
						className="h-10 self-end border-input px-3.5"
						onClick={() => setOpened({ kind: "add-activity" })}
						type="button"
						variant="outline"
					>
						<PlusIcon data-icon="inline-start" />
						Add activity
					</Button>
					<p className="text-subtle text-muted-foreground">
						No activities yet.
					</p>
				</div>
			) : (
				<div className="flex flex-col gap-4">
					<div className="flex flex-wrap items-center gap-2">
						<div className="flex flex-wrap items-center gap-1.5">
							<ToggleGroup.Root
								aria-label="Category"
								className="flex flex-wrap gap-1.5"
								// radix clears a single group when its checked chip is pressed again; the pick stays put
								onValueChange={(next) => {
									if (next !== "") setPickedId(next === ALL ? null : next);
								}}
								type="single"
								value={picked?.id ?? ALL}
							>
								<ToggleGroup.Item className={choicePill} value={ALL}>
									All
								</ToggleGroup.Item>
								{categories.map((each) => (
									<ToggleGroup.Item
										className={choicePill}
										key={each.id}
										value={each.id}
									>
										{each.name}
									</ToggleGroup.Item>
								))}
							</ToggleGroup.Root>
							{/* beside the group, not in it: a radiogroup owns radios only */}
							{categoriesLink?.({
								className: editPill,
								children: (
									<>
										<PencilIcon aria-hidden="true" className="size-4" />
										<span className="sr-only">Edit categories</span>
									</>
								),
							})}
						</div>
						<Button
							className="ml-auto h-10 border-input px-3.5"
							onClick={() => setOpened({ kind: "add-activity" })}
							type="button"
							variant="outline"
						>
							<PlusIcon data-icon="inline-start" />
							Add activity
						</Button>
					</div>

					<section
						aria-labelledby={listId}
						className={cn(
							activityGrid,
							"overflow-hidden rounded-md bg-card frame",
						)}
					>
						<h2 className="sr-only" id={listId}>
							{picked ? `${picked.name} activities` : "All activities"}
						</h2>
						{/* the heads are drawn for the eye; each cell's own words carry it for a reader */}
						<div
							aria-hidden="true"
							className={cn(
								activitySubgrid,
								"hidden bg-(--surface-muted) px-5 py-2 text-caption text-muted-foreground shadow-(--divider-bottom) md:grid",
							)}
						>
							<span>Activity</span>
							<span>Category</span>
							<span>Variants</span>
							<span />
						</div>
						{listed.length === 0 ? (
							<p className="col-span-full px-5 py-4 text-subtle text-muted-foreground">
								{picked
									? `No activities in ${picked.name} yet.`
									: "No activities yet."}
							</p>
						) : (
							<ul className="md:col-span-full md:grid md:grid-cols-subgrid">
								{listed.map(({ activity, categoryName }) => (
									<ActivityRow
										activity={activity}
										categoryName={categoryName}
										key={activity.id}
										onAddVariant={() =>
											setOpened({ kind: "add-variant", activity })
										}
										onEdit={() =>
											setOpened({
												kind: "edit-activity",
												activityId: activity.id,
											})
										}
									/>
								))}
							</ul>
						)}
					</section>
				</div>
			)}

			{below}

			{opened?.kind === "add-activity" ? (
				<AddActivityDialog
					categories={categories}
					categoryId={picked?.id}
					onAddCategory={(name) => onAddCategory({ name })}
					onOpenChange={close}
					onSave={async (values) => refusalIn(await onAddActivity(values))}
				/>
			) : null}

			{editing === undefined ? null : (
				<EditActivityDialog
					activity={editing}
					onDelete={async () =>
						refusalIn(await onDeleteActivity({ activityTypeId: editing.id }))
					}
					onDeleteVariant={
						onDeleteVariant === undefined
							? undefined
							: async (variantId) =>
									refusalIn(await onDeleteVariant({ variantId }))
					}
					onOpenChange={close}
					onRename={async (name) =>
						refusalIn(
							await onRenameActivity({ activityTypeId: editing.id, name }),
						)
					}
					onRenameVariant={
						onRenameVariant === undefined
							? undefined
							: async (variantId, name) =>
									refusalIn(await onRenameVariant({ variantId, name }))
					}
				/>
			)}

			{opened?.kind === "add-variant" ? (
				<AddVariantDialog
					activityName={opened.activity.name}
					onOpenChange={close}
					onSave={async (values) =>
						refusalIn(
							await onAddVariant({
								...values,
								activityTypeId: opened.activity.id,
							}),
						)
					}
					questions={questionsOf(opened.activity)}
				/>
			) : null}
		</div>
	);
}

/** the questions the activity already asks, so a variant added to one keeps its spelling */
const questionsOf = (activity: ComposerActivity): string[] =>
	activity.axes
		.map((group) => group.axis)
		.filter((axis): axis is string => axis !== null);

function ActivityRow({
	activity,
	categoryName,
	onEdit,
	onAddVariant,
}: {
	activity: ComposerActivity;
	categoryName: string;
	onEdit: () => void;
	onAddVariant: () => void;
}) {
	const logs = recordedByLine(activity.recordedBy);

	return (
		<li
			className={cn(
				activitySubgrid,
				"grid min-h-16 grid-cols-[minmax(0,1fr)] items-start gap-y-2 px-5 py-3.5 not-last:shadow-(--divider-bottom)",
			)}
		>
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="text-row-title">{activity.name}</span>
				{/* who logs it is settled when the activity is composed, so here it is a value */}
				{logs === null ? null : (
					<span className="text-note text-muted-foreground">{logs}</span>
				)}
			</span>

			<span className="min-w-0 text-subtle text-muted-foreground">
				{categoryName}
			</span>

			<span className="flex min-w-0 flex-col gap-1.5">
				{activity.axes.map((group) => (
					<span
						className="flex min-w-0 flex-wrap items-center gap-1.5"
						key={group.axis ?? ""}
					>
						{group.axis === null ? null : (
							<span className="text-caption text-muted-foreground">
								{group.axis}
							</span>
						)}
						{group.variants.map((variant) => (
							<span className={pill} key={variant.id}>
								{variant.name}
							</span>
						))}
					</span>
				))}
				<span className="flex">
					<button
						aria-label={`Add a variant to ${activity.name}`}
						className={addPill}
						onClick={onAddVariant}
						type="button"
					>
						<PlusIcon aria-hidden="true" className="size-3" />
						variant
					</button>
				</span>
			</span>

			<span className="flex max-md:justify-end">
				<button
					aria-label={`Edit ${activity.name}`}
					className={editRowPill}
					onClick={onEdit}
					type="button"
				>
					<PencilIcon aria-hidden="true" className="size-3" />
					Edit
				</button>
			</span>
		</li>
	);
}

// one track list on the section, which the head and every row take as a subgrid so the trailing
// auto track sizes once to the Edit pill and columns never drift. through cn so the conformance
// gate sees these class names; a bare string const is invisible to it
const activityGrid = cn(
	"md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto] md:gap-x-4",
);
const activitySubgrid = cn("md:col-span-full md:grid-cols-subgrid");

const pillBox = cn("rounded-pill px-2 py-0.5 text-caption");

const pill = cn(pillBox, "bg-secondary");

// a chip's box, drawn dashed: the chip already has its border, so the dash grows it by nothing
const editPill = cn(choicePill, "border-dashed");

// a pill's box as a press. the line is an outline laid inside the edge rather than a border, which
// would grow the box a pixel a side past the pills beside it; the hit area is 44px tall however
// small the drawn box
const pillPress = cn(
	pillBox,
	"relative inline-flex items-center gap-0.5",
	"outline-1 outline-input -outline-offset-1",
	"after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
	"hover:bg-muted focus-visible:shadow-(--ring-focus)",
);

// drawn dashed where a variant pill is filled
const addPill = cn(pillPress, "outline-dashed");

const editRowPill = cn(pillPress, "outline-solid");
