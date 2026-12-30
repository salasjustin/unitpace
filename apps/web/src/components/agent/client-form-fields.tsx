import { zodResolver } from "@hookform/resolvers/zod";
import { LockIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type RefObject, useRef, useState } from "react";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import type * as z from "zod";
import type { Occupation } from "@/activity/catalogue.server";
import type {
	ClientDetailsDraft,
	ClientPage,
	CorrectMoveResult,
	MoveClientResult,
	RemoveMoveResult,
	SaveDetailsResult,
} from "@/clients/clients.server";
import { clientDetailsInput } from "@/clients/clients-inputs";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { openMonthStart } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";

/** the details as a sheet submits them: the client is the page's, never a field on the form */
export type ClientDetailsEntry = Omit<ClientDetailsDraft, "clientId">;

/**
 * every write the client's page makes answers with the outcome rather than throwing, so a refusal
 * is worded beside the control that caused it. the reason is read as a word here: which reasons a
 * given write can name is its own business, and `refusalWording` covers what it does not
 */
export type WriteOutcome = { ok: true } | { ok: false; reason: string };

/** what marks a field the form submits without: on a client, every one but the alias */
export const Optional = () => (
	<span className="font-regular text-muted-foreground">(optional)</span>
);

/** a box left blank is a field the draft does not carry, which is how each one is cleared */
export const typedOrAbsent = (value: string) => value.trim() || undefined;

/**
 * *Other…*, as the picker's own value. a catalogue id is `[a-z0-9-]` only, so the colon cannot
 * collide with one of the unit's jobs
 */
export const OTHER = "other:typed";

export const WARMTH_BOX = cn(
	"flex min-h-12 items-center justify-center rounded-lg border border-input bg-card text-row-title font-medium outline-none",
	"hover:bg-muted focus-visible:shadow-(--ring-focus) aria-checked:border-primary aria-checked:bg-primary aria-checked:font-semibold aria-checked:text-primary-foreground",
);

/** the height and padding every box on these sheets takes, and the ring a refused one carries */
export const controlBox = cn("h-11 px-3", invalidControl);

/**
 * every reason the four writes a client's page makes can name, taken off the writes themselves —
 * so a key below that no write can answer with is a type error, and a reason renamed at the write
 * is one here too
 */
type Refused = Extract<
	SaveDetailsResult | MoveClientResult | CorrectMoveResult | RemoveMoveResult,
	{ ok: false }
>["reason"];

/**
 * what the agent reads when a write turns a step or a client down. partial on purpose: the shape
 * refusals in that union — an approach reaching for a client, a unit activity — are reachable from
 * no control this page draws, and `SAVE_FAILED` is the right word for a reason nobody can act on
 */
const REFUSAL_WORDING: Partial<Record<Refused, string>> = {
	month_closed:
		"That month is closed. Log days in this month, and last month's up to the 5th.",
	future_day: "That day hasn't started. Pick today or a day before it.",
	unknown_occupation:
		"That job is off the unit's list now. Pick another, or type one.",
	not_the_um: "That isn't the unit's UM any more. Reload and try again.",
	not_creditable: "Only a presentation credits who you were with.",
	step_already_recorded: "That step is already recorded. Reopen the client.",
	already_superseded: "That step has already been fixed. Reopen the client.",
	unknown_activity: "That step is gone. Reopen the client.",
	not_a_client_move: "That step is gone. Reopen the client.",
	unknown_client: "This client is gone. Go back to Clients.",
	no_agent_code: "There are no clients to move on this seat.",
};

const SAVE_FAILED = "That didn't save. Try again.";

function refusalWording(reason: string): string {
	return REFUSAL_WORDING[reason as Refused] ?? SAVE_FAILED;
}

/** which control a refusal is drawn at; `press` is the refusal no control on the sheet carries */
export type RefusalAt = "date" | "job" | "um" | "press";

/** the rest land at the press: they name nothing the agent picked, and re-reading is the answer */
const AT: Partial<Record<Refused, RefusalAt>> = {
	month_closed: "date",
	future_day: "date",
	unknown_occupation: "job",
	not_the_um: "um",
	not_creditable: "um",
};

export interface Refusal {
	at: RefusalAt;
	message: string;
}

/** the write's own reason, as the control that caused it and the words beside it */
export const refusalOf = (reason: string): Refusal => ({
	at: AT[reason as Refused] ?? "press",
	message: refusalWording(reason),
});

export interface DateFieldProps {
	id: string;
	/** manila yyyy-mm-dd: the latest day a step may be dated, and the month the picker opens in */
	today: string;
	value: string;
	onChange: (date: string) => void;
	/** the write turned this day down, so the box carries the mark and points at the wording */
	refusalId?: string;
	ref?: RefObject<HTMLInputElement | null>;
}

/** the day a step happened. the move is filled in after the meeting, so it is never today alone */
export function DateField({
	id,
	today,
	value,
	onChange,
	refusalId,
	ref,
}: DateFieldProps) {
	return (
		<Field className="gap-1.5" data-invalid={!!refusalId || undefined}>
			<FieldLabel htmlFor={id}>Date</FieldLabel>
			<Input
				aria-describedby={refusalId}
				aria-invalid={!!refusalId || undefined}
				className={cn(controlBox, "w-full")}
				id={id}
				max={today}
				min={openMonthStart(today)}
				onChange={(event) => onChange(event.target.value)}
				ref={ref}
				type="date"
				value={value}
			/>
		</Field>
	);
}

export interface WithUmTickProps {
	id: string;
	/** the unit's um, named beside the tick so the agent knows who it credits */
	um: HelperChoice;
	checked: boolean;
	onChange: (checked: boolean) => void;
	refusalId?: string;
	ref?: RefObject<HTMLInputElement | null>;
}

/** whether the um was at the presentation: the tag that credits them, and the only one it takes */
export function WithUmTick({
	id,
	um,
	checked,
	onChange,
	refusalId,
	ref,
}: WithUmTickProps) {
	return (
		<label className="flex min-h-11 items-center gap-3 self-start text-ui">
			<input
				aria-describedby={refusalId}
				aria-invalid={!!refusalId || undefined}
				checked={checked}
				className="size-(--checkbox-size) shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)"
				id={id}
				onChange={(event) => onChange(event.target.checked)}
				ref={ref}
				type="checkbox"
			/>
			<span>
				With UM <span className="text-muted-foreground">{um.name}</span>
			</span>
		</label>
	);
}

/** the tag the write takes: unticked is a presentation all the same, so the absence is sent */
export const umTag = (um: HelperChoice | null, withUm: boolean) =>
	withUm && um !== null ? um.agentCode : undefined;

/**
 * its own ink and its own words: a refused alias repaints the field, and this instruction is not
 * the refusal. it goes wherever an alias is typed (plan/activity-build ticket t9)
 */
export function AliasWarning({ id }: { id: string }) {
	return (
		<p
			className="flex items-start gap-2 rounded-lg bg-notice-fill px-3 py-2.5 text-note font-medium text-foreground"
			id={id}
		>
			<span aria-hidden="true" className="flex h-[1lh] shrink-0 items-center">
				<LockIcon className="size-4 text-notice-mark" />
			</span>
			<span>
				Never put your client's real name on this app. Use a nickname only you
				will recognise.
			</span>
		</p>
	);
}

type DetailsFormInput = z.input<typeof clientDetailsInput>;
type DetailsFormOutput = z.output<typeof clientDetailsInput>;

export type ClientDetailsForm = UseFormReturn<
	DetailsFormInput,
	unknown,
	DetailsFormOutput
>;

/**
 * the details form, seeded from the page's own read. the body holding it is mounted only while its
 * sheet is open, so a fresh read re-seeds it on the next opening rather than a reset restoring the
 * values the form mounted on
 */
export function useClientDetailsForm(client: ClientPage): ClientDetailsForm {
	return useForm<DetailsFormInput, unknown, DetailsFormOutput>({
		resolver: zodResolver(clientDetailsInput),
		defaultValues: {
			clientId: client.id,
			alias: client.alias,
			occupationId: client.occupationId ?? undefined,
			occupationOther: client.occupationOther ?? undefined,
			warmth: client.warmth ?? undefined,
			referrerAlias: client.referrerAlias ?? undefined,
		},
	});
}

/** the client is the page, so the id the schema demands is seeded rather than asked for */
export const detailsEntry = (
	values: DetailsFormOutput,
): ClientDetailsEntry => ({
	alias: values.alias,
	occupationId: values.occupationId,
	occupationOther: values.occupationOther,
	warmth: values.warmth,
	referrerAlias: values.referrerAlias,
});

export interface ClientDetailsFieldsProps {
	form: ClientDetailsForm;
	/** unique per sheet: every id below hangs off it */
	idBase: string;
	/** the unit's occupation list, in its own order; the picker is left out while it is empty */
	occupations: Occupation[];
	/** the write turned the picked job down, so the picker carries the mark */
	refusalId?: string;
	jobRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * what the agent knows about a client: their alias, their job, how well they know them, and who
 * sent them. the same four the appointment sheet starts a client with, and the only edit a
 * client's record has — the alias included, so a mistyped one is theirs to fix (ticket t9)
 */
export function ClientDetailsFields({
	form,
	idBase,
	occupations,
	refusalId,
	jobRef,
}: ClientDetailsFieldsProps) {
	const { control, register, setValue, formState } = form;
	const { errors } = formState;
	const aliasId = `${idBase}-alias`;
	const warningId = `${idBase}-warning`;
	const jobId = `${idBase}-job`;
	const typedJobId = `${idBase}-typed-job`;
	const warmthId = `${idBase}-warmth`;
	const referrerId = `${idBase}-referrer`;

	const occupationId = useWatch({ control, name: "occupationId" });
	const warmth = useWatch({ control, name: "warmth" });
	// the picker's own mode: a job typed under *Other…* is data, and this is which box is open
	const [typing, setTyping] = useState(
		() => form.getValues("occupationOther") !== undefined,
	);
	// a client who already had a typed job opens with that box mounted, so autoFocus there would
	// take the focus off the sheet as it appears; a press is the only other way the box arrives
	const seededTyping = useRef(typing).current;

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
		// radix hands back "" when the checked item is pressed again, which is how this is cleared
		const known = value === "cold" || value === "warm" ? value : undefined;
		setValue("warmth", known, { shouldDirty: true });
	};

	const describedBy = (field: keyof typeof errors, ...more: string[]) =>
		[errors[field] ? `${idBase}-${field}-error` : null, ...more]
			.filter(Boolean)
			.join(" ") || undefined;

	return (
		<>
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
			{occupations.length === 0 ? null : (
				<div className="flex flex-col gap-2">
					<span className="text-label" id={jobId}>
						Occupation <Optional />
					</span>
					<ToggleGroup.Root
						aria-describedby={refusalId}
						aria-labelledby={jobId}
						className="flex flex-wrap gap-1.5"
						onValueChange={pickJob}
						type="single"
						value={typing ? OTHER : (occupationId ?? "")}
					>
						{occupations.map((job, at) => (
							<ToggleGroup.Item
								className={choicePill}
								key={job.id}
								ref={at === 0 ? jobRef : undefined}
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
								autoComplete="off"
								// the pill that revealed the box is not the box: the typing goes here
								autoFocus={!seededTyping}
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
		</>
	);
}
