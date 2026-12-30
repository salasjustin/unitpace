import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarIcon, XIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type * as z from "zod";
import type { Occupation } from "@/activity/catalogue.server";
import { startClientInput } from "@/clients/clients-inputs";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage } from "@/components/form/field-message";
import { saveHeld } from "@/components/form/save";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Sheet,
	SheetClose,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
	AliasWarning,
	controlBox,
	Optional,
	OTHER,
	typedOrAbsent,
	WARMTH_BOX,
} from "./client-form-fields";
import { HomePress } from "./home-press";

type ScheduleFormInput = z.input<typeof startClientInput>;

/** the client an agent starts from a booked meeting, as the sheet submits it */
export type ScheduleDraft = z.output<typeof startClientInput>;

/**
 * why the write turned the client down. the endpoint's own two reasons are both unreachable from a
 * rendered sheet — the seat carries the owner, and the picker is filled from the list the write
 * checks against — so one word covers what is left
 */
export type ScheduleOutcome =
	| { ok: true }
	| { ok: false; problem: "unavailable" };

export interface ScheduleAppointmentSheetProps {
	/** the unit's occupation list, in its own order; the picker is left out entirely while it is empty */
	occupations: Occupation[];
	/**
	 * starts the client. it resolves with the write's own answer rather than throwing, so a refusal
	 * is worded at the press instead of taking the screen down
	 */
	onSchedule(draft: ScheduleDraft): Promise<ScheduleOutcome>;
	className?: string;
}

/**
 * *Schedule an appointment* on Home: the client an agent starts from a meeting they have booked.
 * an alias is the whole of what it asks for — every other field submits absent. Home's own press is
 * the sheet's trigger, so every close hands focus back to it.
 */
export function ScheduleAppointmentSheet({
	occupations,
	onSchedule,
	className,
}: ScheduleAppointmentSheetProps) {
	const [open, setOpen] = useState(false);

	return (
		<Sheet onOpenChange={setOpen} open={open}>
			<SheetTrigger asChild>
				<HomePress
					className={className}
					icon={CalendarIcon}
					label="Schedule an appointment"
				/>
			</SheetTrigger>
			<BottomSheetContent aria-describedby={undefined}>
				{/* mounted only while open, so every opening starts on a blank form */}
				<ScheduleForm
					occupations={occupations}
					onDone={() => setOpen(false)}
					onSchedule={onSchedule}
				/>
			</BottomSheetContent>
		</Sheet>
	);
}

function ScheduleForm({
	occupations,
	onSchedule,
	onDone,
}: Omit<ScheduleAppointmentSheetProps, "className"> & { onDone: () => void }) {
	const idBase = useId();
	const aliasId = `${idBase}-alias`;
	const warningId = `${idBase}-warning`;
	const dateId = `${idBase}-date`;
	const jobId = `${idBase}-job`;
	const typedJobId = `${idBase}-typed-job`;
	const warmthId = `${idBase}-warmth`;
	const referrerId = `${idBase}-referrer`;
	const rootId = `${idBase}-refusal`;

	const { control, register, handleSubmit, setValue, setError, formState } =
		useForm<ScheduleFormInput, unknown, ScheduleDraft>({
			resolver: zodResolver(startClientInput),
			defaultValues: { alias: "" },
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const occupationId = useWatch({ control, name: "occupationId" });
	const warmth = useWatch({ control, name: "warmth" });
	// the picker's own mode: a job typed under *Other…* is data, and this is which box is open
	const [typing, setTyping] = useState(false);

	const pickJob = (value: string) => {
		setTyping(value === OTHER);
		setValue(
			"occupationId",
			value === "" || value === OTHER ? undefined : value,
			{ shouldDirty: true },
		);
		// one field, two columns: whichever the pill isn't, the draft stops carrying
		if (value !== OTHER)
			setValue("occupationOther", undefined, { shouldDirty: true });
	};

	const pickWarmth = (value: string) => {
		// radix hands back "" when the checked item is pressed again, which is how this is skipped
		const known = value === "cold" || value === "warm" ? value : undefined;
		setValue("warmth", known, { shouldDirty: true });
	};

	const schedule = handleSubmit(async (draft) => {
		const outcome = await onSchedule(draft).catch(() => null);
		// the agent's own clients are Home's to re-read; there is nothing left to confirm here
		if (outcome?.ok) return onDone();
		setError("root", { message: "That didn't save. Try again." });
	});

	const describedBy = (field: keyof typeof errors, ...more: string[]) =>
		[errors[field] ? `${idBase}-${field}-error` : null, ...more]
			.filter(Boolean)
			.join(" ") || undefined;

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			noValidate
			onSubmit={(event: FormEvent<HTMLFormElement>) => {
				// a press with nothing typed runs the pass anyway: it is what puts *Enter a
				// nickname.* on the box and the focus in it. only a press in flight is dropped
				if (isSubmitting) {
					event.preventDefault();
					return;
				}
				void schedule(event);
			}}
		>
			<div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3">
				<SheetTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="font-display text-h4">Schedule an appointment</span>
				</SheetTitle>
				<SheetClose asChild>
					<Button
						className="-mr-2.5 size-11"
						size="icon-lg"
						type="button"
						variant="ghost"
					>
						<XIcon className="size-5" />
						<span className="sr-only">Close</span>
					</Button>
				</SheetClose>
			</div>
			<ScrollFade className="min-h-0 flex-1 px-4">
				<FieldGroup className="gap-4.5 pb-4.5">
					<Field className="gap-1.5" data-invalid={!!errors.alias || undefined}>
						<FieldLabel htmlFor={aliasId}>Client</FieldLabel>
						<Input
							{...register("alias")}
							aria-describedby={describedBy("alias", warningId)}
							aria-invalid={!!errors.alias || undefined}
							autoComplete="off"
							className={controlBox}
							id={aliasId}
							placeholder="A nickname"
						/>
						{errors.alias?.message ? (
							<FieldMessage id={`${idBase}-alias-error`}>
								{errors.alias.message}
							</FieldMessage>
						) : null}
						<AliasWarning id={warningId} />
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor={dateId}>
							<span>
								Date <Optional />
							</span>
						</FieldLabel>
						<Input
							{...register("scheduledOn", { setValueAs: typedOrAbsent })}
							aria-describedby={describedBy("scheduledOn")}
							aria-invalid={!!errors.scheduledOn || undefined}
							className={cn(controlBox, "w-auto")}
							id={dateId}
							type="date"
						/>
						{errors.scheduledOn?.message ? (
							<FieldMessage id={`${idBase}-scheduledOn-error`}>
								{errors.scheduledOn.message}
							</FieldMessage>
						) : null}
					</Field>
					{occupations.length === 0 ? null : (
						<div className="flex flex-col gap-2">
							<span className="text-label" id={jobId}>
								Occupation <Optional />
							</span>
							<ToggleGroup.Root
								aria-labelledby={jobId}
								className="flex flex-wrap gap-1.5"
								onValueChange={pickJob}
								type="single"
								value={typing ? OTHER : (occupationId ?? "")}
							>
								{occupations.map((job) => (
									<ToggleGroup.Item
										className={choicePill}
										key={job.id}
										value={job.id}
									>
										{job.name}
									</ToggleGroup.Item>
								))}
								<ToggleGroup.Item className={choicePill} value={OTHER}>
									Other…
								</ToggleGroup.Item>
							</ToggleGroup.Root>
							{typing ? (
								<Field
									className="gap-1.5 pt-1"
									data-invalid={!!errors.occupationOther || undefined}
								>
									<FieldLabel htmlFor={typedJobId}>Their job</FieldLabel>
									<Input
										{...register("occupationOther", {
											setValueAs: typedOrAbsent,
										})}
										aria-describedby={describedBy("occupationOther")}
										aria-invalid={!!errors.occupationOther || undefined}
										// the pill that revealed the box is not the box: the typing goes here
										autoFocus
										autoComplete="off"
										className={controlBox}
										id={typedJobId}
									/>
									{errors.occupationOther?.message ? (
										<FieldMessage id={`${idBase}-occupationOther-error`}>
											{errors.occupationOther.message}
										</FieldMessage>
									) : null}
								</Field>
							) : null}
						</div>
					)}
					<div className="flex flex-col gap-2">
						<span className="text-label" id={warmthId}>
							How well do you know them? <Optional />
						</span>
						<ToggleGroup.Root
							aria-labelledby={warmthId}
							className="grid grid-cols-2 gap-2"
							onValueChange={pickWarmth}
							type="single"
							value={warmth ?? ""}
						>
							<ToggleGroup.Item className={WARMTH_BOX} value="cold">
								Cold
							</ToggleGroup.Item>
							<ToggleGroup.Item className={WARMTH_BOX} value="warm">
								Warm
							</ToggleGroup.Item>
						</ToggleGroup.Root>
					</div>
					<Field className="gap-1.5">
						<FieldLabel htmlFor={referrerId}>
							<span>
								Referred by <Optional />
							</span>
						</FieldLabel>
						<Input
							{...register("referrerAlias", { setValueAs: typedOrAbsent })}
							aria-describedby={describedBy("referrerAlias")}
							aria-invalid={!!errors.referrerAlias || undefined}
							autoComplete="off"
							className={controlBox}
							id={referrerId}
							placeholder="Who sent them your way"
						/>
						{errors.referrerAlias?.message ? (
							<FieldMessage id={`${idBase}-referrerAlias-error`}>
								{errors.referrerAlias.message}
							</FieldMessage>
						) : null}
					</Field>
				</FieldGroup>
			</ScrollFade>
			<div className="flex shrink-0 flex-col border-border border-t px-4 pt-3">
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div role="alert">
					{errors.root?.message ? (
						<div className="pb-1.5">
							<FieldMessage id={rootId}>{errors.root.message}</FieldMessage>
						</div>
					) : null}
				</div>
				<Button
					aria-busy={isSubmitting}
					aria-describedby={errors.root ? rootId : undefined}
					aria-disabled={held}
					className="h-12 w-full rounded-lg aria-disabled:opacity-(--overlay-disabled)"
					type="submit"
				>
					<span className="text-button-lg font-semibold">
						{isSubmitting ? "Scheduling…" : "Schedule it"}
					</span>
				</Button>
			</div>
		</form>
	);
}
