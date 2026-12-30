import { zodResolver } from "@hookform/resolvers/zod";
import { MailIcon } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type * as z from "zod";
import { inviteInput } from "@/auth/seat-inputs";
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
} from "@/components/ui/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";

type InviteFormInput = z.input<typeof inviteInput>;
export type InviteValues = z.output<typeof inviteInput>;
type InviteRole = InviteValues["role"];

export type InviteOutcome =
	| { ok: true; seatId: string }
	| { ok: false; reason: "email_taken" | "agent_code_taken" | "forbidden" }
	| { ok: false; reason: "email_failed"; seatId: string };

/**
 * a person the screen already knows about — a code the carrier reported with no seat on it. the
 * fields it fills stay editable; email is the one thing the carrier never has, so it starts empty
 */
export type InvitePrefill = {
	name: string;
	agentCode: string;
	/** the carrier's own appointment date, manila yyyy-mm-dd; null where none is recorded */
	appointmentDate: string | null;
};

export type InviteAgentDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** yyyy-mm-dd in manila; the appointment date starts here */
	today: string;
	/** absent, the form opens blank */
	prefill?: InvitePrefill;
	/** the dialog closes itself once the seat is saved: on `ok`, and on `email_failed`, which the caller reports */
	onInvite: (values: InviteValues) => Promise<InviteOutcome>;
	/** the seats this viewer may invite; the role picker shows only when there are several */
	roles?: readonly InviteRole[];
};

const agentOnly: readonly InviteRole[] = ["agent"];

const roleLabel: Record<InviteRole, string> = {
	agent: "Agent",
	admin: "Admin",
};

const codeCopy: Record<InviteRole, { label: string; help: string }> = {
	agent: {
		label: "Agent code",
		help: "No code from Pru yet? Type a temporary one and correct it later.",
	},
	admin: {
		label: "Agent code (optional)",
		help: "Only if this admin also sells. Leave it blank otherwise.",
	},
};

const taken = {
	email_taken: ["email", "That email already has a seat."],
	agent_code_taken: ["agentCode", "That agent code already has a seat."],
} as const;

export function InviteAgentDialog({
	open,
	onOpenChange,
	today,
	prefill,
	onInvite,
	roles = agentOnly,
}: InviteAgentDialogProps) {
	useFocusReturn(open);
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				{/* mounted only while open, so every opening starts from the form this one is seeded with */}
				<InviteForm
					today={today}
					prefill={prefill}
					roles={roles}
					onInvite={onInvite}
					onDone={() => onOpenChange(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

function InviteForm({
	today,
	prefill,
	roles,
	onInvite,
	onDone,
}: {
	today: string;
	prefill: InvitePrefill | undefined;
	roles: readonly InviteRole[];
	onInvite: InviteAgentDialogProps["onInvite"];
	onDone: () => void;
}) {
	const sent = useSaveConfirmation();
	const { control, register, handleSubmit, reset, setError, formState } =
		useForm<InviteFormInput, unknown, InviteValues>({
			resolver: zodResolver(inviteInput),
			defaultValues: {
				name: prefill?.name ?? "",
				email: "",
				agentCode: prefill?.agentCode ?? "",
				role: "agent",
				// the carrier's own date where it reported one, today for someone it never has
				appointmentDate: prefill?.appointmentDate ?? today,
			},
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const invite = handleSubmit(async (values) => {
		const outcome = await onInvite(values).catch(() => null);
		if (!outcome) {
			setError("root", { message: "The invite didn't send. Try again." });
			return;
		}
		if (outcome.ok || outcome.reason === "email_failed") {
			// the seat exists now: what was sent is the new baseline, so the press is held again
			// and the same form can't invite the same person twice
			reset(values);
			sent.confirm();
			// a failed email is the caller's to report, never a success
			if (outcome.ok) toast.success(`Invite sent to ${values.name}.`);
			onDone();
			return;
		}
		if (outcome.reason === "forbidden") {
			setError("root", { message: "You can't invite this seat." });
			return;
		}
		const [field, message] = taken[outcome.reason];
		setError(field, { message }, { shouldFocus: true });
	});

	const describedBy = (field: keyof typeof errors, ...more: string[]) =>
		[errors[field] ? `invite-${field}-error` : null, ...more]
			.filter(Boolean)
			.join(" ") || undefined;

	const input = cn("h-10 px-3", invalidControl);
	const role = useWatch({ control, name: "role" });
	const code = codeCopy[role];

	return (
		<>
			<DialogHeader>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">
						Invite {roleLabel[role].toLowerCase()}
					</span>
				</DialogTitle>
			</DialogHeader>
			<SaveForm held={held} onEdit={sent.clear} onSubmit={invite}>
				<FieldGroup className="gap-4.5">
					{roles.length > 1 ? (
						<FieldSet>
							<FieldLegend variant="label" className="mb-1.5">
								Role
							</FieldLegend>
							<Controller
								control={control}
								name="role"
								// an agent code refused as missing stops being missing on a switch to admin
								rules={{ deps: "agentCode" }}
								render={({ field }) => (
									<RadioGroup
										name={field.name}
										value={field.value}
										onValueChange={field.onChange}
										className="flex gap-6"
									>
										{roles.map((option) => (
											<Field
												key={option}
												orientation="horizontal"
												className="w-auto gap-2"
											>
												<RadioGroupItem
													value={option}
													id={`invite-role-${option}`}
												/>
												<FieldLabel htmlFor={`invite-role-${option}`}>
													{roleLabel[option]}
												</FieldLabel>
											</Field>
										))}
									</RadioGroup>
								)}
							/>
						</FieldSet>
					) : null}
					<Field className="gap-1.5">
						<FieldLabel htmlFor="invite-name">Name</FieldLabel>
						<Input
							{...register("name")}
							id="invite-name"
							autoComplete="off"
							aria-invalid={errors.name ? true : undefined}
							aria-describedby={describedBy("name")}
							className={input}
						/>
						{errors.name?.message ? (
							<FieldMessage id="invite-name-error">
								{errors.name.message}
							</FieldMessage>
						) : null}
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor="invite-email">Email</FieldLabel>
						<Input
							{...register("email")}
							id="invite-email"
							type="email"
							// prefilled, the name and the code are already right: the email is what she is here to type
							autoFocus={prefill !== undefined}
							autoComplete="off"
							aria-invalid={errors.email ? true : undefined}
							aria-describedby={describedBy("email")}
							className={input}
						/>
						{errors.email?.message ? (
							<FieldMessage id="invite-email-error">
								{errors.email.message}
							</FieldMessage>
						) : null}
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor="invite-agentCode">{code.label}</FieldLabel>
						<Input
							{...register("agentCode")}
							id="invite-agentCode"
							inputMode="numeric"
							autoComplete="off"
							aria-invalid={errors.agentCode ? true : undefined}
							aria-describedby={describedBy(
								"agentCode",
								"invite-agentCode-help",
							)}
							className={cn(input, "font-mono font-bold")}
						/>
						{errors.agentCode?.message ? (
							<FieldMessage id="invite-agentCode-error">
								{errors.agentCode.message}
							</FieldMessage>
						) : null}
						<FieldDescription id="invite-agentCode-help">
							{/* the role sits on a child: the vendored description's cn would drop it */}
							<span className="text-caption font-regular">{code.help}</span>
						</FieldDescription>
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor="invite-appointmentDate">
							Appointment date
						</FieldLabel>
						<Input
							{...register("appointmentDate", {
								// cleared is a date the invite does not carry, which leaves the agent row's
								// own date alone rather than standing in for it
								setValueAs: (value: string) => value || undefined,
							})}
							id="invite-appointmentDate"
							type="date"
							aria-invalid={errors.appointmentDate ? true : undefined}
							aria-describedby={describedBy("appointmentDate")}
							className={input}
						/>
						{errors.appointmentDate?.message ? (
							<FieldMessage id="invite-appointmentDate-error">
								{errors.appointmentDate.message}
							</FieldMessage>
						) : null}
					</Field>
				</FieldGroup>
				<DialogFooter className="flex-row justify-end pt-1">
					<DialogClose asChild>
						<Button
							type="button"
							variant="outline"
							className="h-10 border-input px-4.5"
						>
							Cancel
						</Button>
					</DialogClose>
					<SaveButton
						held={held}
						icon={<MailIcon aria-hidden="true" data-icon="inline-start" />}
						label="Send invite"
						refusalId={errors.root ? "invite-root-error" : undefined}
						saved={sent.showing}
						savedLabel="Sent"
						saving={isSubmitting}
						savingLabel="Sending…"
					/>
				</DialogFooter>
				{errors.root?.message ? (
					<FieldMessage id="invite-root-error">
						{errors.root.message}
					</FieldMessage>
				) : null}
			</SaveForm>
		</>
	);
}
