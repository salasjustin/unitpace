import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import { dangerGhost } from "@/components/danger-press";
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
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { PlanRow } from "@/plans/plans.server";
import {
	type AddPlanInput,
	addPlanInput,
	PLAN_CURRENCIES,
	PLAN_TYPES,
	type PlanCurrency,
	type PlanType,
} from "@/plans/plans-inputs";

/** the four types as the drawn screen spells them; the column stores the key beside each */
export const PLAN_TYPE_LABEL: Record<PlanType, string> = {
	investment_linked: "Investment-linked",
	health: "Health",
	term: "Term",
	accident: "Accident",
};

/** only the message survives a server function's boundary; a rejection carrying none gets `fallback` */
export function messageFrom(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}

/** a product the caller already knows the carrier's words for, which an add can start from */
export interface PlanSeed {
	napCode: string;
	fullName: string;
}

export interface PlanFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** the plan being edited; null adds one, which is the only time the product code is editable */
	plan: PlanRow | null;
	/** what an add opens with in its boxes; read only while `plan` is null */
	seed?: PlanSeed;
	/** the add or the save; its rejection is drawn in the form and every typed value kept */
	onSave: (values: AddPlanInput) => Promise<void>;
	/**
	 * retiring leaves the dialog: the caller closes it and reports a failure on the row. passed
	 * only on an edit of an active plan
	 */
	onRetire?: () => void;
}

/** the one form that both adds a plan and edits one (spec/product.md §Plans) */
export function PlanFormDialog({
	open,
	onOpenChange,
	plan,
	seed,
	onSave,
	onRetire,
}: PlanFormDialogProps) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				{/* mounted only while open, so every opening starts from the plan it was opened on */}
				<PlanForm
					onDone={() => onOpenChange(false)}
					onRetire={onRetire}
					onSave={onSave}
					plan={plan}
					seed={seed}
				/>
			</DialogContent>
		</Dialog>
	);
}

/** the boxes as the dom holds them: every field is a string, and a cleared one is the unset value */
interface PlanFormValues {
	fullName: string;
	shortName: string;
	napCode: string;
	type: PlanType | "";
	currency: PlanCurrency | "";
}

function PlanForm({
	plan,
	seed,
	onSave,
	onRetire,
	onDone,
}: {
	plan: PlanRow | null;
	seed?: PlanSeed;
	onSave: PlanFormDialogProps["onSave"];
	onRetire?: () => void;
	onDone: () => void;
}) {
	const adding = plan === null;
	const { control, register, handleSubmit, setError, clearErrors, formState } =
		useForm<PlanFormValues, unknown, AddPlanInput>({
			// the clearable fields are z.preprocess, whose input type is `unknown`, so the resolver
			// infers away the shape of the three boxes that can be emptied. they hold strings
			resolver: zodResolver(addPlanInput) as Resolver<
				PlanFormValues,
				unknown,
				AddPlanInput
			>,
			// the plan wins over the seed: an edit already holds the name the um settled on
			defaultValues: {
				fullName: plan?.fullName ?? seed?.fullName ?? "",
				shortName: plan?.shortName ?? "",
				napCode: plan?.napCode ?? seed?.napCode ?? "",
				type: plan?.type ?? "",
				currency: plan?.currency ?? "",
			},
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (values) => {
		try {
			await onSave(values);
		} catch (error) {
			setError("root", {
				message: messageFrom(error, "That didn't save. Try again."),
			});
			return;
		}
		if (adding) toast.success(`“${values.fullName}” added.`);
		onDone();
	});

	const input = cn("h-10 px-3", invalidControl);

	return (
		<>
			<DialogHeader>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">{adding ? "Add a plan" : "Edit plan"}</span>
				</DialogTitle>
			</DialogHeader>
			<SaveForm
				held={held}
				// a refusal the server wrote about the code stops standing once the code is retyped
				onEdit={() => {
					if (errors.root) clearErrors("root");
				}}
				onSubmit={save}
			>
				<FieldGroup className="gap-4.5">
					<Field className="gap-1.5">
						<FieldLabel htmlFor="plan-fullName">Plan name</FieldLabel>
						<Input
							{...register("fullName")}
							aria-describedby={
								errors.fullName ? "plan-fullName-error" : undefined
							}
							aria-invalid={errors.fullName ? true : undefined}
							autoComplete="off"
							className={input}
							id="plan-fullName"
							placeholder="PRULink Elite Protector 20"
						/>
						{errors.fullName?.message ? (
							<FieldMessage id="plan-fullName-error">
								{errors.fullName.message}
							</FieldMessage>
						) : null}
					</Field>

					<Field className="gap-1.5">
						<FieldLabel htmlFor="plan-shortName">Name in lists</FieldLabel>
						<Input
							{...register("shortName")}
							autoComplete="off"
							className={input}
							id="plan-shortName"
							placeholder="Elite 20"
						/>
					</Field>

					<Field className="gap-1.5">
						<FieldLabel htmlFor="plan-napCode">Product code</FieldLabel>
						<Input
							{...register("napCode")}
							aria-describedby={
								errors.napCode ? "plan-napCode-error" : undefined
							}
							aria-invalid={errors.napCode ? true : undefined}
							autoComplete="off"
							// the code is the plan's identity: shown on an edit, and never rewritten
							className={cn(
								input,
								"font-mono font-bold read-only:bg-(--surface-muted)",
							)}
							id="plan-napCode"
							readOnly={!adding}
						/>
						{errors.napCode?.message ? (
							<FieldMessage id="plan-napCode-error">
								{errors.napCode.message}
							</FieldMessage>
						) : null}
					</Field>

					<Field className="gap-1.5">
						<FieldLabel htmlFor="plan-type">Type</FieldLabel>
						<Controller
							control={control}
							name="type"
							render={({ field }) => (
								<Select
									name={field.name}
									onValueChange={field.onChange}
									value={field.value}
								>
									<SelectTrigger
										className="w-full px-3 data-[size=default]:h-10 data-placeholder:text-(--text-placeholder)"
										id="plan-type"
									>
										<SelectValue placeholder="Choose a type" />
									</SelectTrigger>
									<SelectContent>
										<SelectGroup>
											{PLAN_TYPES.map((type) => (
												<SelectItem key={type} value={type}>
													{PLAN_TYPE_LABEL[type]}
												</SelectItem>
											))}
										</SelectGroup>
									</SelectContent>
								</Select>
							)}
						/>
					</Field>

					<FieldSet>
						<FieldLegend
							className="mb-1.5"
							id="plan-currency-label"
							variant="label"
						>
							Currency
						</FieldLegend>
						<Controller
							control={control}
							name="currency"
							render={({ field }) => (
								<ToggleGroup
									aria-labelledby="plan-currency-label"
									className="h-10 w-full bg-muted p-1"
									onValueChange={field.onChange}
									spacing={1}
									type="single"
									value={field.value}
								>
									{PLAN_CURRENCIES.map((currency) => (
										<ToggleGroupItem
											className={currencyOption}
											key={currency}
											value={currency}
										>
											{currency}
										</ToggleGroupItem>
									))}
								</ToggleGroup>
							)}
						/>
					</FieldSet>
				</FieldGroup>

				{errors.root?.message ? (
					<FieldMessage id="plan-root-error">
						{errors.root.message}
					</FieldMessage>
				) : null}

				{/* three presses on an edit: they wrap rather than crush on a phone */}
				<DialogFooter className="flex-row flex-wrap items-center justify-end pt-1">
					{onRetire ? (
						<Button
							className={cn("mr-auto h-10 px-4.5", dangerGhost)}
							onClick={onRetire}
							type="button"
							variant="destructive"
						>
							Retire this plan
						</Button>
					) : null}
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
						label={adding ? "Add plan" : "Save"}
						refusalId={errors.root ? "plan-root-error" : undefined}
						// the dialog closes on the answer, so there is no press left to confirm on
						saved={false}
						saving={isSubmitting}
						savingLabel={adding ? "Adding…" : "Saving…"}
					/>
				</DialogFooter>
			</SaveForm>
		</>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const currencyOption = cn(
	"h-8 flex-1 rounded-(--radius-4) text-muted-foreground",
	"data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-(--ring-default)",
);
