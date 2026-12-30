import { zodResolver } from "@hookform/resolvers/zod";
import {
	type Resolver,
	type UseFormRegisterReturn,
	type UseFormSetError,
	useForm,
} from "react-hook-form";
import { toast } from "sonner";
import type * as z from "zod";
import { Optional } from "@/components/agent/client-form-fields";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { SaveButton, SaveForm, saveHeld } from "@/components/form/save";
import { segmentOption } from "@/components/form/segment-option";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { messageFrom } from "@/components/um/plan-form-dialog";
import { cn } from "@/lib/utils";
import {
	type AddableKind,
	addJourneyItemInput,
	renameJourneyItemInput,
} from "@/recruit/journey-inputs";
import { type JourneyRefusal, refusalWording } from "./journey-refusals";

const SAVE_FAILED = "That didn’t save. Try again.";

const box = cn("h-10 px-3", invalidControl);

/** the two kinds an add may choose, as the presses spell them and the validator names them */
const KIND_LABEL: Record<AddableKind, string> = {
	tick: "A tick",
	dated: "A dated tick",
};

/**
 * a duplicate name is drawn at the box it was typed in, and focus goes back there; every other
 * reason names no control on these forms and lands at the press instead
 */
function drawRefusal(
	refusal: JourneyRefusal,
	groupName: string,
	setError: UseFormSetError<{ name: string }>,
): void {
	const message = refusalWording(refusal, groupName);
	if (refusal.reason === "duplicate_name") {
		setError("name", { message }, { shouldFocus: true });
		return;
	}
	setError("root", { message });
}

const editEntryInput = renameJourneyItemInput.pick({ name: true, note: true });

type EditEntry = z.infer<typeof editEntryInput>;

/** the boxes as the dom holds them: a subtitle never set opens blank */
interface EditFormValues {
	name: string;
	note: string;
}

export interface EditRequirementDialogProps {
	/** the name it opens on */
	name: string;
	/** the subtitle it opens on */
	note: string | null;
	/** the item's own group, where the new name must be free */
	groupName: string;
	onSave: (entry: EditEntry) => Promise<JourneyRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/** a requirement edited in place: its id, and every recruit's progress against it, stays */
export function EditRequirementDialog({
	name,
	note,
	groupName,
	onSave,
	onOpenChange,
}: EditRequirementDialogProps) {
	const { register, handleSubmit, setError, clearErrors, formState } = useForm<
		EditFormValues,
		unknown,
		EditEntry
	>({
		// the schema also takes a null note; the box only ever holds a string
		resolver: zodResolver(editEntryInput) as Resolver<
			EditFormValues,
			unknown,
			EditEntry
		>,
		defaultValues: { name, note: note ?? "" },
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (entry) => {
		try {
			const refusal = await onSave(entry);
			if (refusal === null) {
				onOpenChange(false);
				return;
			}
			drawRefusal(
				refusal,
				groupName,
				setError as UseFormSetError<{ name: string }>,
			);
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
						<span className="text-h4">Edit this requirement</span>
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
							<FieldLabel htmlFor="requirement-name">Name</FieldLabel>
							<Input
								{...register("name")}
								aria-describedby={
									errors.name ? "requirement-name-error" : undefined
								}
								aria-invalid={errors.name ? true : undefined}
								autoComplete="off"
								className={box}
								id="requirement-name"
							/>
							{errors.name?.message ? (
								<FieldMessage id="requirement-name-error">
									{errors.name.message}
								</FieldMessage>
							) : null}
						</Field>
						<SubtitleField
							error={errors.note?.message}
							id="requirement-note"
							registration={register("note")}
						/>
					</FieldGroup>

					{errors.root?.message ? (
						<FieldMessage id="requirement-root-error">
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
							label="Save"
							refusalId={errors.root ? "requirement-root-error" : undefined}
							saved={false}
							saving={isSubmitting}
						/>
					</DialogFooter>
				</SaveForm>
			</DialogContent>
		</Dialog>
	);
}

/** the grey line under a requirement's name; left blank, the requirement carries none */
function SubtitleField({
	id,
	registration,
	error,
}: {
	id: string;
	registration: UseFormRegisterReturn;
	error: string | undefined;
}) {
	const errorId = `${id}-error`;
	return (
		<Field className="gap-1.5">
			<FieldLabel htmlFor={id}>
				Subtitle <Optional />
			</FieldLabel>
			<Input
				{...registration}
				aria-describedby={error ? errorId : undefined}
				aria-invalid={error ? true : undefined}
				autoComplete="off"
				className={box}
				id={id}
			/>
			{error ? <FieldMessage id={errorId}>{error}</FieldMessage> : null}
		</Field>
	);
}

const addEntryInput = addJourneyItemInput.omit({ group: true });

export type RequirementEntry = z.infer<typeof addEntryInput>;

/** the boxes as the dom holds them: no kind until the admin picks one */
interface RequirementFormValues {
	name: string;
	kind: AddableKind | "";
	note: string;
}

export interface AddRequirementDialogProps {
	/** the group it lands at the end of, named on the dialog so the press is unambiguous */
	groupName: string;
	onSave: (entry: RequirementEntry) => Promise<JourneyRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * a new requirement at the end of one group: a tick, or a tick with a date per recruit. the four
 * payments and the coding pair are the journey's own, so neither is offered
 */
export function AddRequirementDialog({
	groupName,
	onSave,
	onOpenChange,
}: AddRequirementDialogProps) {
	const {
		register,
		handleSubmit,
		setError,
		clearErrors,
		setValue,
		watch,
		formState,
	} = useForm<RequirementFormValues, unknown, RequirementEntry>({
		// the enum refuses the empty choice the toggle group mounts with, which is the point
		resolver: zodResolver(addEntryInput) as Resolver<
			RequirementFormValues,
			unknown,
			RequirementEntry
		>,
		defaultValues: { name: "", kind: "", note: "" },
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);
	const kind = watch("kind");

	const save = handleSubmit(async (entry) => {
		try {
			const refusal = await onSave(entry);
			if (refusal === null) {
				toast.success(`“${entry.name}” added to ${groupName}.`);
				onOpenChange(false);
				return;
			}
			drawRefusal(
				refusal,
				groupName,
				setError as UseFormSetError<{ name: string }>,
			);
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
						<span className="text-h4">Add a requirement to {groupName}</span>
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
							<FieldLabel htmlFor="requirement-new-name">
								Requirement
							</FieldLabel>
							<Input
								{...register("name")}
								aria-describedby={
									errors.name ? "requirement-new-name-error" : undefined
								}
								aria-invalid={errors.name ? true : undefined}
								autoComplete="off"
								className={box}
								id="requirement-new-name"
							/>
							{errors.name?.message ? (
								<FieldMessage id="requirement-new-name-error">
									{errors.name.message}
								</FieldMessage>
							) : null}
						</Field>

						<FieldSet>
							<FieldLegend
								className="mb-1.5"
								id="requirement-kind-label"
								variant="label"
							>
								What it records
							</FieldLegend>
							<ToggleGroup
								aria-describedby={
									errors.kind ? "requirement-kind-error" : undefined
								}
								aria-labelledby="requirement-kind-label"
								className="h-10 w-full bg-muted p-1"
								onValueChange={(value) =>
									setValue("kind", value as AddableKind, {
										shouldDirty: true,
										shouldValidate: true,
									})
								}
								spacing={1}
								type="single"
								value={kind}
							>
								{(["tick", "dated"] as const).map((option) => (
									<ToggleGroupItem
										className={segmentOption}
										key={option}
										value={option}
									>
										{KIND_LABEL[option]}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							{errors.kind?.message ? (
								<FieldMessage id="requirement-kind-error">
									{errors.kind.message}
								</FieldMessage>
							) : null}
						</FieldSet>

						<SubtitleField
							error={errors.note?.message}
							id="requirement-new-note"
							registration={register("note")}
						/>
					</FieldGroup>

					{errors.root?.message ? (
						<FieldMessage id="requirement-add-error">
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
							label="Add requirement"
							refusalId={errors.root ? "requirement-add-error" : undefined}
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
