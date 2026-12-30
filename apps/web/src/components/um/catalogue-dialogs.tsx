import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useId, useState } from "react";
import {
	type FieldPath,
	type Resolver,
	type UseFormSetError,
	useForm,
} from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import {
	addVariantInput,
	createActivityInput,
	createCategoryInput,
	type RecordedByInput,
	renameActivityInput,
	renameVariantInput,
} from "@/activity/catalogue-inputs";
import type {
	ComposerActivity,
	CreateCategoryResult,
} from "@/activity/compose-catalogue.server";
import { Optional } from "@/components/agent/client-form-fields";
import { dangerGhost, dangerOutline } from "@/components/danger-press";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	SaveButton,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import { segmentOption } from "@/components/form/segment-option";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Field,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useFocusReturn } from "@/components/use-focus-return";
import type { RecordedBy } from "@/db/schema";
import { cn } from "@/lib/utils";
import { type ComposeRefusal, refusalWording } from "./catalogue-refusals";
import { ConfirmDialog } from "./confirm-dialog";
import { messageFrom } from "./plan-form-dialog";

const SAVE_FAILED = "That didn’t save. Try again.";

const box = cn("h-10 px-3", invalidControl);

/** who logs an activity, as the two presses spell it; the column stores the key beside each */
export const RECORDED_BY_LABEL: Record<RecordedByInput, string> = {
	agent: "The agent",
	unit: "The unit",
};

/**
 * the same choice read back off a composed row, where it is a value and not a control. a composed
 * row carries only the two the um chooses between; the other three sources on the column belong to
 * write paths she does not compose, and say nothing on this screen
 */
const LOGGED_BY: Partial<Record<RecordedBy, string>> = {
	agent: "the agent logs it",
	unit: "the unit logs it",
};

export const recordedByLine = (recordedBy: RecordedBy): string | null =>
	LOGGED_BY[recordedBy] ?? null;

/**
 * a duplicate name is drawn at the box the um typed it in, and focus goes back there; every other
 * reason names no control on these forms and lands at the press instead
 */
function drawRefusal<Values extends { name: string }>(
	refusal: ComposeRefusal,
	setError: UseFormSetError<Values>,
	/** the box that named it, where a form holds two names */
	// every form here holds a `name`, which the generic parameter cannot prove on its own
	box: FieldPath<Values> = "name" as FieldPath<Values>,
): void {
	const message = refusalWording(refusal);
	if (refusal.reason === "duplicate_name") {
		setError(box, { message }, { shouldFocus: true });
		return;
	}
	setError("root", { message });
}

export interface CatalogueNameDialogProps {
	title: string;
	label: string;
	/** the endpoint's own rules for this name, so the box refuses what the write would */
	schema: z.ZodType<{ name: string }, { name: string }>;
	/** the name held, which the box opens on */
	initialName: string;
	submitLabel: string;
	savingLabel: string;
	placeholder?: string;
	onSave: (name: string) => Promise<ComposeRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * the one-box form a category is renamed in. open while mounted, so each opening starts from the
 * row it was opened on
 */
export function CatalogueNameDialog({
	title,
	label,
	schema,
	initialName,
	submitLabel,
	savingLabel,
	placeholder,
	onSave,
	onOpenChange,
}: CatalogueNameDialogProps) {
	const { register, handleSubmit, setError, clearErrors, formState } = useForm<{
		name: string;
	}>({
		resolver: zodResolver(schema),
		defaultValues: { name: initialName },
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async ({ name }) => {
		try {
			const refusal = await onSave(name);
			if (refusal === null) {
				onOpenChange(false);
				return;
			}
			drawRefusal(refusal, setError);
		} catch (error) {
			setError("root", { message: messageFrom(error, SAVE_FAILED) });
		}
	});

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">{title}</span>
					</DialogTitle>
				</DialogHeader>
				<SaveForm
					held={held}
					onEdit={() => {
						if (errors.root) clearErrors("root");
					}}
					onSubmit={save}
				>
					<FieldGroup className="gap-4.5">
						<Field className="gap-1.5">
							<FieldLabel htmlFor="catalogue-name">{label}</FieldLabel>
							<Input
								{...register("name")}
								aria-describedby={
									errors.name ? "catalogue-name-error" : undefined
								}
								aria-invalid={errors.name ? true : undefined}
								autoComplete="off"
								className={box}
								id="catalogue-name"
								placeholder={placeholder}
							/>
							{errors.name?.message ? (
								<FieldMessage id="catalogue-name-error">
									{errors.name.message}
								</FieldMessage>
							) : null}
						</Field>
					</FieldGroup>

					{errors.root?.message ? (
						<FieldMessage id="catalogue-root-error">
							{errors.root.message}
						</FieldMessage>
					) : null}

					<DialogFooter className="flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button
								className="h-10 border-input px-4.5"
								type="button"
								variant="outline"
							>
								Cancel
							</Button>
						</DialogClose>
						<SaveButton
							held={held}
							label={submitLabel}
							refusalId={errors.root ? "catalogue-root-error" : undefined}
							saved={false}
							saving={isSubmitting}
							savingLabel={savingLabel}
						/>
					</DialogFooter>
				</SaveForm>
			</DialogContent>
		</Dialog>
	);
}

const PICK_CATEGORY = "Pick a category";

/** the picker's last item: a category named in this form and created on its save */
const NEW_CATEGORY = "new-category";

// the picker only offers the unit's own ids, so the box needs a worded refusal of the empty
// choice and nothing more; the endpoint still holds the id to its own rule
const activityEntryInput = createActivityInput
	.extend({
		categoryId: z.string(PICK_CATEGORY).min(1, PICK_CATEGORY),
		categoryName: z.string(),
	})
	.superRefine(
		(entry, context) => {
			if (entry.categoryId !== NEW_CATEGORY) return;
			const named = createCategoryInput.shape.name.safeParse(
				entry.categoryName,
			);
			if (named.success) return;
			for (const issue of named.error.issues) {
				context.addIssue({
					code: "custom",
					path: ["categoryName"],
					message: issue.message,
				});
			}
		},
		{
			// zod skips an object's refinement once any field has failed; the category's name is
			// reported beside the others on the same press, not on the one after. safe on a partial
			// entry: the body reads nothing before it has checked the picker's value
			when: () => true,
		},
	);

type ActivityFormEntry = z.infer<typeof activityEntryInput>;

export type ActivityEntry = z.infer<typeof createActivityInput>;

/** the boxes as the dom holds them: nobody logs it until she says who does */
interface ActivityFormValues {
	categoryId: string;
	categoryName: string;
	name: string;
	recordedBy: RecordedByInput | "";
}

export interface AddActivityDialogProps {
	/** every category it could land in, in the unit's own order */
	categories: { id: string; name: string }[];
	/** the category the list is filtered to; left out, she picks one before it saves */
	categoryId?: string;
	/** a category named in this form, created before the activity that goes in it */
	onAddCategory: (name: string) => Promise<CreateCategoryResult>;
	onSave: (values: ActivityEntry) => Promise<ComposeRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * a new activity in one category, which may be one she names here. who logs it is settled here
 * and nowhere else — a composed row carries it as a value afterwards, so the choice is asked for
 * rather than defaulted
 */
export function AddActivityDialog({
	categories,
	categoryId,
	onAddCategory,
	onSave,
	onOpenChange,
}: AddActivityDialogProps) {
	// a category created on a save whose activity was then refused. the read that lists it may not
	// have landed yet, and the picker has to hold it either way so the next press does not name it
	// a second time
	const [created, setCreated] = useState<{ id: string; name: string } | null>(
		null,
	);
	const {
		register,
		handleSubmit,
		setError,
		clearErrors,
		setValue,
		watch,
		formState,
	} = useForm<ActivityFormValues, unknown, ActivityFormEntry>({
		// the enum refuses the empty choice the toggle group mounts with, which is the point
		resolver: zodResolver(activityEntryInput) as Resolver<
			ActivityFormValues,
			unknown,
			ActivityFormEntry
		>,
		defaultValues: {
			// with nothing composed yet, naming one is the only way in
			categoryId: categoryId ?? (categories.length === 0 ? NEW_CATEGORY : ""),
			categoryName: "",
			name: "",
			recordedBy: "",
		},
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);
	const recordedBy = watch("recordedBy");
	const pickedCategory = watch("categoryId");
	const naming = pickedCategory === NEW_CATEGORY;
	const choices =
		created === null || categories.some((each) => each.id === created.id)
			? categories
			: [...categories, created];

	const save = handleSubmit(async ({ categoryName, ...values }) => {
		try {
			let into = values.categoryId;
			// the category this dialog made, on this press or on one whose activity was refused
			let madeCategory = created?.id === into ? created.name : null;
			if (into === NEW_CATEGORY) {
				const made = await onAddCategory(categoryName);
				if (!made.ok) {
					drawRefusal(made, setError, "categoryName");
					return;
				}
				into = made.id;
				madeCategory = categoryName;
				setCreated({ id: made.id, name: categoryName });
				setValue("categoryId", made.id);
			}
			const refusal = await onSave({ ...values, categoryId: into });
			if (refusal === null) {
				toast.success(
					madeCategory === null
						? `“${values.name}” added.`
						: `“${values.name}” added to “${madeCategory}”.`,
				);
				onOpenChange(false);
				return;
			}
			drawRefusal(refusal, setError);
		} catch (error) {
			setError("root", { message: messageFrom(error, SAVE_FAILED) });
		}
	});

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Add an activity</span>
					</DialogTitle>
				</DialogHeader>
				<SaveForm
					held={held}
					onEdit={() => {
						if (errors.root) clearErrors("root");
					}}
					onSubmit={save}
				>
					<FieldGroup className="gap-4.5">
						<Field className="gap-1.5">
							<FieldLabel htmlFor="activity-category">Category</FieldLabel>
							<Select
								onValueChange={(value) => {
									// radix's hidden native select reports "" when the value moves to an item it
									// has not rendered yet — the category a refused save just made. nothing
									// here picks the empty choice, so it is never an answer
									if (value === "") return;
									setValue("categoryId", value, {
										shouldDirty: true,
										shouldValidate: true,
									});
								}}
								value={pickedCategory}
							>
								<SelectTrigger
									aria-describedby={
										errors.categoryId ? "activity-category-error" : undefined
									}
									aria-invalid={errors.categoryId ? true : undefined}
									className="w-full px-3 data-[size=default]:h-10 data-placeholder:text-(--text-placeholder)"
									id="activity-category"
								>
									<SelectValue placeholder="Choose a category" />
								</SelectTrigger>
								<SelectContent>
									{choices.length === 0 ? null : (
										<>
											<SelectGroup>
												{choices.map((category) => (
													<SelectItem key={category.id} value={category.id}>
														{category.name}
													</SelectItem>
												))}
											</SelectGroup>
											<SelectSeparator />
										</>
									)}
									<SelectGroup>
										<SelectItem value={NEW_CATEGORY}>New category…</SelectItem>
									</SelectGroup>
								</SelectContent>
							</Select>
							{errors.categoryId?.message ? (
								<FieldMessage id="activity-category-error">
									{errors.categoryId.message}
								</FieldMessage>
							) : null}
						</Field>

						{naming ? (
							<Field className="gap-1.5">
								<FieldLabel htmlFor="activity-category-name">
									Category name
								</FieldLabel>
								<Input
									{...register("categoryName")}
									aria-describedby={
										errors.categoryName
											? "activity-category-name-error"
											: undefined
									}
									aria-invalid={errors.categoryName ? true : undefined}
									autoComplete="off"
									className={box}
									id="activity-category-name"
									placeholder="Advertisement"
								/>
								{errors.categoryName?.message ? (
									<FieldMessage id="activity-category-name-error">
										{errors.categoryName.message}
									</FieldMessage>
								) : null}
							</Field>
						) : null}

						<Field className="gap-1.5">
							<FieldLabel htmlFor="activity-name">Activity</FieldLabel>
							<Input
								{...register("name")}
								aria-describedby={
									errors.name ? "activity-name-error" : undefined
								}
								aria-invalid={errors.name ? true : undefined}
								autoComplete="off"
								className={box}
								id="activity-name"
								placeholder="Booth"
							/>
							{errors.name?.message ? (
								<FieldMessage id="activity-name-error">
									{errors.name.message}
								</FieldMessage>
							) : null}
						</Field>

						<FieldSet>
							<FieldLegend
								className="mb-1.5"
								id="activity-recorded-by-label"
								variant="label"
							>
								Who logs it
							</FieldLegend>
							<ToggleGroup
								aria-describedby={
									errors.recordedBy ? "activity-recorded-by-error" : undefined
								}
								aria-labelledby="activity-recorded-by-label"
								className="h-10 w-full bg-muted p-1"
								onValueChange={(value) =>
									setValue("recordedBy", value as RecordedByInput, {
										shouldDirty: true,
										shouldValidate: true,
									})
								}
								spacing={1}
								type="single"
								value={recordedBy}
							>
								{(["agent", "unit"] as const).map((who) => (
									<ToggleGroupItem
										className={segmentOption}
										key={who}
										value={who}
									>
										{RECORDED_BY_LABEL[who]}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							{errors.recordedBy?.message ? (
								<FieldMessage id="activity-recorded-by-error">
									{errors.recordedBy.message}
								</FieldMessage>
							) : null}
						</FieldSet>
					</FieldGroup>

					{errors.root?.message ? (
						<FieldMessage id="activity-root-error">
							{errors.root.message}
						</FieldMessage>
					) : null}

					<DialogFooter className="flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button
								className="h-10 border-input px-4.5"
								type="button"
								variant="outline"
							>
								Cancel
							</Button>
						</DialogClose>
						<SaveButton
							held={held}
							label="Add activity"
							refusalId={errors.root ? "activity-root-error" : undefined}
							saved={false}
							saving={isSubmitting}
							savingLabel="Adding…"
						/>
					</DialogFooter>
				</SaveForm>
			</DialogContent>
		</Dialog>
	);
}

const variantEntryInput = addVariantInput.omit({ activityTypeId: true });

export type VariantEntry = z.infer<typeof variantEntryInput>;

export interface AddVariantDialogProps {
	activityName: string;
	/** the questions this activity already asks, offered so a reused one keeps its spelling */
	questions: string[];
	onSave: (values: VariantEntry) => Promise<ComposeRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/** a variant on one activity. variants are add-only, so this is the whole of what it does */
export function AddVariantDialog({
	activityName,
	questions,
	onSave,
	onOpenChange,
}: AddVariantDialogProps) {
	const { register, handleSubmit, setError, clearErrors, formState } =
		useForm<VariantEntry>({
			resolver: zodResolver(variantEntryInput),
			// the column's null is the single question, so an untouched box sends no question at all
			defaultValues: { axis: undefined, name: "" },
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (values) => {
		try {
			const refusal = await onSave(values);
			if (refusal === null) {
				toast.success(`“${values.name}” added to “${activityName}”.`);
				onOpenChange(false);
				return;
			}
			drawRefusal(refusal, setError);
		} catch (error) {
			setError("root", { message: messageFrom(error, SAVE_FAILED) });
		}
	});

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Add a variant to {activityName}</span>
					</DialogTitle>
				</DialogHeader>
				<SaveForm
					held={held}
					onEdit={() => {
						if (errors.root) clearErrors("root");
					}}
					onSubmit={save}
				>
					<FieldGroup className="gap-4.5">
						<Field className="gap-1.5">
							<FieldLabel htmlFor="variant-name">Variant</FieldLabel>
							<Input
								{...register("name")}
								aria-describedby={
									errors.name ? "variant-name-error" : undefined
								}
								aria-invalid={errors.name ? true : undefined}
								autoComplete="off"
								className={box}
								id="variant-name"
								placeholder="FB wall"
							/>
							{errors.name?.message ? (
								<FieldMessage id="variant-name-error">
									{errors.name.message}
								</FieldMessage>
							) : null}
						</Field>

						<Field className="gap-1.5">
							<FieldLabel htmlFor="variant-axis">
								Question it answers <Optional />
							</FieldLabel>
							<Input
								{...register("axis", {
									// blank is absent rather than an empty string, which would open a
									// second question reading as no question at all
									setValueAs: (value: string) => value.trim() || undefined,
								})}
								aria-describedby={
									errors.axis ? "variant-axis-error" : undefined
								}
								aria-invalid={errors.axis ? true : undefined}
								autoComplete="off"
								className={box}
								id="variant-axis"
								list={questions.length === 0 ? undefined : "variant-axis-held"}
								placeholder="where"
							/>
							{questions.length === 0 ? null : (
								<datalist id="variant-axis-held">
									{questions.map((question) => (
										<option key={question} value={question} />
									))}
								</datalist>
							)}
							{errors.axis?.message ? (
								<FieldMessage id="variant-axis-error">
									{errors.axis.message}
								</FieldMessage>
							) : null}
						</Field>
					</FieldGroup>

					{errors.root?.message ? (
						<FieldMessage id="variant-root-error">
							{errors.root.message}
						</FieldMessage>
					) : null}

					<DialogFooter className="flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button
								className="h-10 border-input px-4.5"
								type="button"
								variant="outline"
							>
								Cancel
							</Button>
						</DialogClose>
						<SaveButton
							held={held}
							label="Add variant"
							refusalId={errors.root ? "variant-root-error" : undefined}
							saved={false}
							saving={isSubmitting}
							savingLabel="Adding…"
						/>
					</DialogFooter>
				</SaveForm>
			</DialogContent>
		</Dialog>
	);
}

type NameSchema = z.ZodType<{ name: string }, { name: string }>;

const activityName: NameSchema = renameActivityInput.pick({ name: true });
const variantName: NameSchema = renameVariantInput.pick({ name: true });

/**
 * a name edited where it is shown, saved on its own press beside the box. the saved name becomes the
 * box's resting value, so the press holds again until the next edit
 */
function InlineName({
	id,
	label,
	labelShown,
	name,
	schema,
	of,
	trailing,
	onSave,
}: {
	id: string;
	label: string;
	/** drawn above the box; otherwise it only names the box */
	labelShown: boolean;
	name: string;
	/** the endpoint's own rules for this name, so the box refuses what the write would */
	schema: NameSchema;
	/** what a repeated save press saves, for a reader who meets it out of its row */
	of?: string;
	/** a press that sits after the save, on the same line */
	trailing?: ReactNode;
	onSave: (name: string) => Promise<ComposeRefusal | null>;
}) {
	const { register, handleSubmit, setError, clearErrors, reset, formState } =
		useForm<{ name: string }>({
			resolver: zodResolver(schema),
			defaultValues: { name },
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);
	const confirmation = useSaveConfirmation();
	const errorId = `${id}-error`;
	const rootId = `${id}-root-error`;

	const save = handleSubmit(async (values) => {
		try {
			const refusal = await onSave(values.name);
			if (refusal === null) {
				reset(values);
				confirmation.confirm();
				return;
			}
			drawRefusal(refusal, setError);
		} catch (error) {
			setError("root", { message: messageFrom(error, SAVE_FAILED) });
		}
	});

	return (
		<SaveForm
			className="gap-1.5"
			held={held}
			onEdit={() => {
				confirmation.clear();
				if (errors.root) clearErrors("root");
			}}
			onSubmit={save}
		>
			{labelShown ? <FieldLabel htmlFor={id}>{label}</FieldLabel> : null}
			<div className="flex items-center gap-2">
				<Input
					{...register("name")}
					aria-describedby={errors.name ? errorId : undefined}
					aria-invalid={errors.name ? true : undefined}
					aria-label={labelShown ? undefined : label}
					autoComplete="off"
					className={cn(box, "min-w-0 flex-1")}
					id={id}
				/>
				<SaveButton
					held={held}
					label="Save"
					of={of}
					refusalId={errors.root ? rootId : undefined}
					saved={confirmation.showing}
					saving={isSubmitting}
				/>
				{trailing}
			</div>
			{errors.name?.message ? (
				<FieldMessage id={errorId}>{errors.name.message}</FieldMessage>
			) : null}
			{errors.root?.message ? (
				<FieldMessage id={rootId}>{errors.root.message}</FieldMessage>
			) : null}
		</SaveForm>
	);
}

type Variant = ComposerActivity["axes"][number]["variants"][number];

/** one variant: its name as the box that renames it, and its delete, each where the caller wired one */
function VariantRow({
	variant,
	onRename,
	onDelete,
}: {
	variant: Variant;
	onRename?: (name: string) => Promise<ComposeRefusal | null>;
	onDelete?: () => Promise<ComposeRefusal | null>;
}) {
	const id = useId();
	const [confirming, setConfirming] = useState(false);
	useFocusReturn(confirming);
	const [refused, setRefused] = useState<string | null>(null);
	const refusalId = `${id}-delete-error`;

	const deletePress =
		onDelete === undefined ? null : (
			<Button
				aria-describedby={refused === null ? undefined : refusalId}
				aria-label={`Delete ${variant.name}`}
				className={cn("h-10 px-2.5", dangerGhost)}
				onClick={() => {
					setRefused(null);
					setConfirming(true);
				}}
				type="button"
				variant="destructive"
			>
				Delete
			</Button>
		);

	return (
		<li className="flex flex-col gap-1.5">
			{onRename === undefined ? (
				<div className="flex min-h-10 items-center gap-2">
					<span className="min-w-0 flex-1 text-ui">{variant.name}</span>
					{deletePress}
				</div>
			) : (
				<InlineName
					id={id}
					label={variant.name}
					labelShown={false}
					name={variant.name}
					of={variant.name}
					onSave={onRename}
					schema={variantName}
					trailing={deletePress}
				/>
			)}
			{/* the refusal lands on the row it refuses, and the delete press points at it */}
			{refused === null ? null : (
				<FieldMessage id={refusalId}>{refused}</FieldMessage>
			)}
			{onDelete !== undefined && confirming ? (
				<ConfirmDialog
					confirmingLabel="Deleting…"
					confirmLabel="Delete variant"
					description={null}
					onAct={async () => {
						const refusal = await onDelete();
						if (refusal !== null) setRefused(refusalWording(refusal));
						return null;
					}}
					onOpenChange={setConfirming}
					title={`Delete “${variant.name}”?`}
				/>
			) : null}
		</li>
	);
}

export interface EditActivityDialogProps {
	activity: ComposerActivity;
	onRename: (name: string) => Promise<ComposeRefusal | null>;
	/** left out, each variant name is shown and not edited */
	onRenameVariant?: (
		variantId: string,
		name: string,
	) => Promise<ComposeRefusal | null>;
	/** left out, no variant offers a delete */
	onDeleteVariant?: (variantId: string) => Promise<ComposeRefusal | null>;
	onDelete: () => Promise<ComposeRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * everything the um changes on one activity once it is composed: its name, its variants each
 * renamed or deleted in place, and the activity deleted outright
 */
export function EditActivityDialog({
	activity,
	onRename,
	onRenameVariant,
	onDeleteVariant,
	onDelete,
	onOpenChange,
}: EditActivityDialogProps) {
	const id = useId();
	const [deleting, setDeleting] = useState(false);
	useFocusReturn(deleting);
	const variantsId = `${id}-variants`;
	const groups = activity.axes.filter((group) => group.variants.length > 0);

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="flex max-h-(--dialog-max-h) flex-col gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Edit {activity.name}</span>
					</DialogTitle>
				</DialogHeader>

				{/* the side padding is the room a box's focus ring takes past the clipped region */}
				<ScrollFade className="-mx-1 flex min-h-0 flex-1 flex-col gap-4.5 px-1">
					<InlineName
						id={`${id}-name`}
						label="Name"
						labelShown
						name={activity.name}
						onSave={onRename}
						schema={activityName}
					/>

					{groups.length === 0 ? null : (
						<section
							aria-labelledby={variantsId}
							className="flex flex-col gap-3"
						>
							<h3 className="text-label" id={variantsId}>
								Variants
							</h3>
							{groups.map((group, index) => {
								const axisId = `${id}-axis-${index}`;
								return (
									<div className="flex flex-col gap-1.5" key={group.axis ?? ""}>
										{group.axis === null ? null : (
											<span
												className="text-caption text-muted-foreground"
												id={axisId}
											>
												{group.axis}
											</span>
										)}
										<ul
											aria-labelledby={group.axis === null ? undefined : axisId}
											className="flex flex-col gap-2"
										>
											{group.variants.map((variant) => (
												<VariantRow
													key={variant.id}
													onDelete={
														onDeleteVariant === undefined
															? undefined
															: () => onDeleteVariant(variant.id)
													}
													onRename={
														onRenameVariant === undefined
															? undefined
															: (name) => onRenameVariant(variant.id, name)
													}
													variant={variant}
												/>
											))}
										</ul>
									</div>
								);
							})}
						</section>
					)}
				</ScrollFade>

				<DialogFooter className="flex-row justify-start pt-1">
					<Button
						className={cn("h-10 px-4", dangerOutline)}
						onClick={() => setDeleting(true)}
						type="button"
						variant="destructive"
					>
						Delete activity
					</Button>
				</DialogFooter>

				{deleting ? (
					<ConfirmDialog
						confirmingLabel="Deleting…"
						confirmLabel="Delete activity"
						description={
							activity.axes.length === 0 ? null : "Its variants go with it."
						}
						onAct={async () => {
							const denied = await onDelete();
							if (denied !== null) return refusalWording(denied);
							// the activity is gone, so the dialog that edits it goes too
							onOpenChange(false);
							return null;
						}}
						onOpenChange={setDeleting}
						title={`Delete “${activity.name}”?`}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
