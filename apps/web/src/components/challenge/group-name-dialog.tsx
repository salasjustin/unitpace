import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { createChallengeGroupInput } from "@/challenge/challenge-inputs";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { SaveButton, SaveForm, saveHeld } from "@/components/form/save";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
	type ChallengeRefusal,
	challengeRefusal,
	SAVE_FAILED,
} from "./challenge-refusals";

const groupNameInput = createChallengeGroupInput.pick({ name: true });

export interface GroupNameDialogProps {
	title: string;
	submitLabel: string;
	savingLabel: string;
	/** the name it opens on: a rename starts from the one held, an add from nothing */
	initialName?: string;
	onSave: (name: string) => Promise<{ ok: true } | ChallengeRefusal>;
	/** the toast a landed save reports; a save that needs none (a rename) passes nothing */
	savedMessage?: (name: string) => string;
	onOpenChange: (open: boolean) => void;
}

/**
 * a group added or renamed, open while mounted. a name the challenge already holds is drawn at the
 * box and focus goes back there; any other refusal names no box and lands at the press
 */
export function GroupNameDialog({
	title,
	submitLabel,
	savingLabel,
	initialName = "",
	onSave,
	savedMessage,
	onOpenChange,
}: GroupNameDialogProps) {
	const ids = useId();
	const { register, handleSubmit, setError, clearErrors, formState } = useForm<{
		name: string;
	}>({
		resolver: zodResolver(groupNameInput),
		defaultValues: { name: initialName },
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async ({ name }) => {
		try {
			const result = await onSave(name);
			if (result.ok) {
				if (savedMessage) toast.success(savedMessage(name));
				onOpenChange(false);
				return;
			}
			const message = challengeRefusal(result);
			if (result.reason === "duplicate_name")
				setError("name", { message }, { shouldFocus: true });
			else setError("root", { message });
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	const nameError = errors.name?.message;
	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="gap-4.5 sm:max-w-(--dialog-w)"
			>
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
					<Field
						className="gap-1.5"
						data-invalid={nameError ? true : undefined}
					>
						<FieldLabel htmlFor={`${ids}-name`}>Group</FieldLabel>
						<Input
							{...register("name")}
							aria-describedby={nameError ? `${ids}-name-error` : undefined}
							aria-invalid={nameError ? true : undefined}
							autoComplete="off"
							className={cn("h-10 px-3", invalidControl)}
							id={`${ids}-name`}
							placeholder="Knowledge"
						/>
						{nameError ? (
							<FieldMessage id={`${ids}-name-error`}>{nameError}</FieldMessage>
						) : null}
					</Field>
					{errors.root?.message ? (
						<FieldMessage id={`${ids}-root`}>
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
							refusalId={errors.root ? `${ids}-root` : undefined}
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
