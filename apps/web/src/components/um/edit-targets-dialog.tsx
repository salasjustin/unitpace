import { zodResolver } from "@hookform/resolvers/zod";
import type { ReactNode } from "react";
import { type UseFormRegisterReturn, useForm } from "react-hook-form";
import type * as z from "zod";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	SaveButton,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SalesTargets } from "@/settings/sales-targets.server";
import { salesTargetsInput } from "@/settings/settings-inputs";

type TargetsFormInput = z.input<typeof salesTargetsInput>;
/** the pair as the server takes it: whole pesos, never the strings the boxes held */
export type SalesTargetValues = z.output<typeof salesTargetsInput>;

/** the seat is checked again on the way in, so a save can still come back refused */
export type SaveTargetsOutcome =
	| { ok: true }
	| { ok: false; reason: "forbidden" };

export interface EditTargetsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** the pair in force for the viewed month; the boxes open on it */
	targets: SalesTargets;
	/** the dialog closes itself once the targets are saved */
	onSave: (values: SalesTargetValues) => Promise<SaveTargetsOutcome>;
	/** the control that opens it, and where focus goes back to when it closes */
	trigger: ReactNode;
}

const SAVE_FAILED = "The targets didn't save. Try again.";
const FORBIDDEN = "You can't change the unit's targets.";

/** the two monthly figures the unit is read against (spec/product.md §5, Edit targets) */
export function EditTargetsDialog({
	open,
	onOpenChange,
	targets,
	onSave,
	trigger,
}: EditTargetsDialogProps) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				{/* mounted only while open, so every opening starts from the targets in force */}
				<TargetsForm
					onDone={() => onOpenChange(false)}
					onSave={onSave}
					targets={targets}
				/>
			</DialogContent>
		</Dialog>
	);
}

function TargetsForm({
	targets,
	onSave,
	onDone,
}: {
	targets: SalesTargets;
	onSave: EditTargetsDialogProps["onSave"];
	onDone: () => void;
}) {
	const saved = useSaveConfirmation();
	const { register, handleSubmit, reset, setError, clearErrors, formState } =
		useForm<TargetsFormInput, unknown, SalesTargetValues>({
			resolver: zodResolver(salesTargetsInput),
			defaultValues: targets,
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (values) => {
		clearErrors("root");
		const outcome = await onSave(values).catch(() => null);
		if (!outcome) {
			setError("root", { message: SAVE_FAILED });
			return;
		}
		if (!outcome.ok) {
			setError("root", { message: FORBIDDEN });
			return;
		}
		// what was saved is the new baseline, so the same form can't write the same pair twice
		reset(values);
		saved.confirm();
		onDone();
	});

	return (
		<>
			<DialogHeader>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">Edit targets</span>
				</DialogTitle>
			</DialogHeader>
			<SaveForm held={held} onEdit={saved.clear} onSubmit={save}>
				<FieldGroup className="gap-4.5">
					<PesoField
						error={errors.teamMonthly?.message}
						id="targets-team"
						label="Team monthly target"
						registration={register("teamMonthly", { setValueAs: asAmount })}
					/>
					<PesoField
						error={errors.perAgentMonthly?.message}
						id="targets-agent"
						label="Per-agent monthly target"
						registration={register("perAgentMonthly", {
							setValueAs: asAmount,
						})}
					/>
				</FieldGroup>
				<p className="text-note font-regular text-(--slate-600)">
					Applies from this month on. Past months keep the target they had.
				</p>
				<DialogFooter className="flex-row justify-end pt-1">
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
						label="Save targets"
						refusalId={errors.root ? "targets-root-error" : undefined}
						saved={saved.showing}
						saving={isSubmitting}
					/>
				</DialogFooter>
				{errors.root?.message ? (
					<FieldMessage id="targets-root-error">
						{errors.root.message}
					</FieldMessage>
				) : null}
			</SaveForm>
		</>
	);
}

/** one peso box, the sign inside its left-hand padding; the sign is drawn, never announced */
function PesoField({
	id,
	label,
	registration,
	error,
}: {
	id: string;
	label: string;
	registration: UseFormRegisterReturn;
	error?: string;
}) {
	return (
		<Field className="gap-1.5">
			<FieldLabel htmlFor={id}>
				{/* the role sits on a child: the vendored label's cn would drop it */}
				<span className="text-note font-medium">{label}</span>
			</FieldLabel>
			<div className="relative flex items-center">
				<span
					aria-hidden="true"
					className="absolute left-3 text-subtle text-muted-foreground"
				>
					₱
				</span>
				<Input
					{...registration}
					aria-describedby={error ? `${id}-error` : undefined}
					aria-invalid={error ? true : undefined}
					autoComplete="off"
					className={cn("h-10 pr-3 pl-7", invalidControl)}
					id={id}
					inputMode="numeric"
				/>
			</div>
			{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
		</Field>
	);
}

/**
 * an amount as she is free to type it: the separators she reads the figure with are not part of
 * the number. an empty box is NaN rather than `Number("")`'s zero, so it is refused as missing
 * rather than saved as a target of nothing.
 *
 * react-hook-form runs this over the seeded default too, so the pair in force arrives as itself
 */
function asAmount(value: string | number): number {
	if (typeof value === "number") return value;
	return value.trim() === "" ? Number.NaN : Number(value.replace(/,/g, ""));
}
