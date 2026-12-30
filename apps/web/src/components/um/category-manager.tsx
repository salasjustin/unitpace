import { type ReactElement, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type * as z from "zod";
import {
	type deleteCategoryInput,
	renameCategoryInput,
} from "@/activity/catalogue-inputs";
import type {
	ComposerCategory,
	DeleteCategoryResult,
	RenameCategoryResult,
} from "@/activity/compose-catalogue.server";
import { dangerGhost, dangerSolid } from "@/components/danger-press";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useFocusReturn } from "@/components/use-focus-return";
import { useRemovedRowFocus } from "@/components/use-removed-row-focus";
import { cn } from "@/lib/utils";
import { CatalogueNameDialog } from "./catalogue-dialogs";
import { activityCount, refusalIn, refusalWording } from "./catalogue-refusals";
import { CrumbTrail } from "./crumb-trail";

/** each write's payload, as its own validator spells it */
export type CategoryRename = z.infer<typeof renameCategoryInput>;
export type CategoryRemoval = z.infer<typeof deleteCategoryInput>;

export interface CategoryManagerProps {
	/** the unit's categories in its own composed order; an empty one is still in it */
	categories: ComposerCategory[];
	/** the crumb back to Activities: the route's own link element */
	backLink: ReactElement;
	onRenameCategory: (values: CategoryRename) => Promise<RenameCategoryResult>;
	onDeleteCategory: (values: CategoryRemoval) => Promise<DeleteCategoryResult>;
	className?: string;
}

type Opened =
	| { kind: "rename"; category: ComposerCategory }
	| { kind: "delete"; category: ComposerCategory };

/** the unit's categories, one row each, renamed and deleted here; a new one is named while adding an activity */
export function CategoryManager({
	categories,
	backLink,
	onRenameCategory,
	onDeleteCategory,
	className,
}: CategoryManagerProps) {
	const [opened, setOpened] = useState<Opened | null>(null);
	const close = () => setOpened(null);
	useFocusReturn(opened !== null);
	const { listRef, headingRef, onRowFocus } = useRemovedRowFocus(
		categories.map((category) => category.id),
	);

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<CrumbTrail
				back={backLink}
				current="Categories"
				headingRef={headingRef}
			/>

			{categories.length === 0 ? (
				<p className="text-subtle text-muted-foreground">No categories yet.</p>
			) : (
				<ul
					aria-label="Categories"
					className="overflow-hidden rounded-md bg-card frame"
					ref={listRef}
				>
					{categories.map((category) => (
						<li
							className="flex min-h-16 items-center gap-4 px-5 py-3.5 not-last:shadow-(--divider-bottom)"
							key={category.id}
							onFocus={() => onRowFocus(category.id)}
						>
							<span className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="text-row-title">{category.name}</span>
								<span className="text-note text-muted-foreground">
									{category.activityCount === 0
										? "No activities"
										: activityCount(category.activityCount)}
								</span>
							</span>
							<span className="flex items-center gap-1">
								<Button
									aria-label={`Rename ${category.name}`}
									className={rowPress}
									onClick={() => setOpened({ kind: "rename", category })}
									type="button"
									variant="ghost"
								>
									Rename
								</Button>
								<Button
									aria-label={`Delete ${category.name}`}
									className={cn(rowPress, dangerGhost)}
									onClick={() => setOpened({ kind: "delete", category })}
									type="button"
									variant="destructive"
								>
									Delete
								</Button>
							</span>
						</li>
					))}
				</ul>
			)}

			{opened?.kind === "rename" ? (
				<CatalogueNameDialog
					initialName={opened.category.name}
					label="Name"
					onOpenChange={close}
					onSave={async (name) =>
						refusalIn(
							await onRenameCategory({ categoryId: opened.category.id, name }),
						)
					}
					savingLabel="Saving…"
					schema={renameCategoryInput.pick({ name: true })}
					submitLabel="Save"
					title="Rename this category"
				/>
			) : null}

			{opened?.kind === "delete" ? (
				<DeleteCategoryDialog
					category={opened.category}
					moveChoices={categories.filter(
						(each) => each.id !== opened.category.id,
					)}
					onDelete={(moveTo) =>
						onDeleteCategory({ categoryId: opened.category.id, moveTo })
					}
					onOpenChange={close}
				/>
			) : null}
		</div>
	);
}

type Phase =
	| { kind: "idle" }
	| { kind: "acting" }
	| { kind: "refused"; message: string };

const FAILED = "That didn’t delete. Try again.";

/**
 * a category's delete behind a confirm. one holding activities asks where they go before the press
 * carries it; a count gone stale since the read is caught by the write's own refusal, which opens
 * the same choice
 */
function DeleteCategoryDialog({
	category,
	moveChoices,
	onDelete,
	onOpenChange,
}: {
	category: ComposerCategory;
	/** every other category its activities could move to, in the unit's own order */
	moveChoices: { id: string; name: string }[];
	onDelete: (moveTo?: string) => Promise<DeleteCategoryResult>;
	onOpenChange: (open: boolean) => void;
}) {
	const destinationId = useId();
	const destinationMessageId = useId();
	const errorId = useId();
	const destinationRef = useRef<HTMLButtonElement>(null);
	const [phase, setPhase] = useState<Phase>({ kind: "idle" });
	const [refusedInUse, setRefusedInUse] = useState(false);
	const [moveTo, setMoveTo] = useState("");
	const [destinationMissing, setDestinationMissing] = useState(false);
	const moving = category.activityCount > 0 || refusedInUse;
	const nowhereToMove = moving && moveChoices.length === 0;
	const acting = phase.kind === "acting";
	const held = acting || nowhereToMove;

	const remove = async () => {
		if (held) return;
		if (moving && moveTo === "") {
			setDestinationMissing(true);
			destinationRef.current?.focus();
			return;
		}
		setPhase({ kind: "acting" });
		try {
			const result = await onDelete(moving ? moveTo : undefined);
			if (result.ok) {
				if (result.movedActivityCount > 0) {
					const destination = moveChoices.find(
						(choice) => choice.id === moveTo,
					);
					// the moved activities show on Activities, not here where the row simply goes
					toast.success(
						`${activityCount(result.movedActivityCount)} moved to ${destination?.name ?? "another category"}.`,
					);
				}
				onOpenChange(false);
				return;
			}
			if (result.reason === "category_in_use") setRefusedInUse(true);
			setPhase({ kind: "refused", message: refusalWording(result) });
		} catch {
			setPhase({ kind: "refused", message: FAILED });
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				// radix wires a description itself, and warns on none unless told there is none
				{...(moving ? {} : { "aria-describedby": undefined })}
				className="gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">{`Delete “${category.name}”?`}</span>
					</DialogTitle>
					{moving ? (
						<DialogDescription>
							<span className="text-subtle text-(--slate-600)">
								{category.activityCount > 0
									? `It holds ${activityCount(category.activityCount)}. Pick where ${
											category.activityCount === 1 ? "it goes" : "they go"
										}.`
									: "Pick where its activities go."}
							</span>
						</DialogDescription>
					) : null}
				</DialogHeader>

				{!moving ? null : nowhereToMove ? (
					<p className="text-subtle text-muted-foreground">
						No other category to move them to yet.
					</p>
				) : (
					<Field className="gap-1.5">
						<FieldLabel htmlFor={destinationId}>
							Where its activities go
						</FieldLabel>
						<Select
							onValueChange={(next) => {
								// radix answers "" when the value moves to an item it has not rendered
								if (next === "") return;
								setMoveTo(next);
								setDestinationMissing(false);
							}}
							value={moveTo}
						>
							<SelectTrigger
								aria-describedby={
									destinationMissing ? destinationMessageId : undefined
								}
								aria-invalid={destinationMissing || undefined}
								className={cn(
									"w-full px-3 data-[size=default]:h-10 data-placeholder:text-(--text-placeholder)",
									invalidControl,
								)}
								id={destinationId}
								ref={destinationRef}
							>
								<SelectValue placeholder="Choose a category" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{moveChoices.map((choice) => (
										<SelectItem key={choice.id} value={choice.id}>
											{choice.name}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
						{destinationMissing ? (
							<FieldMessage id={destinationMessageId}>
								Pick a category.
							</FieldMessage>
						) : null}
					</Field>
				)}

				<DialogFooter className="flex-row justify-end pt-1">
					{/* focus opens on the way out, not on the press that commits */}
					<DialogClose asChild>
						<Button
							className="h-10 border-input px-4.5"
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
					</DialogClose>
					<Button
						aria-busy={acting}
						aria-describedby={phase.kind === "refused" ? errorId : undefined}
						aria-disabled={held}
						className={cn(
							"h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)",
							dangerSolid,
						)}
						onClick={() => void remove()}
						type="button"
						variant="destructive"
					>
						{acting
							? "Deleting…"
							: moving
								? "Delete and move"
								: "Delete category"}
					</Button>
				</DialogFooter>
				{/* a refusal no field carries is drawn beside the press that earned it */}
				{phase.kind === "refused" ? (
					<FieldMessage id={errorId}>{phase.message}</FieldMessage>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

// 44px on a finger, the desktop control height on a mouse
const rowPress = cn("h-11 px-2.5 pointer-fine:h-9");
