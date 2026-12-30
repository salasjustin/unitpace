import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRightIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useId, useState } from "react";
import {
	type FieldErrors,
	type UseFormRegisterReturn,
	useController,
	useForm,
} from "react-hook-form";
import type * as z from "zod";
import {
	createChallengeFromInput,
	createChallengeInput,
} from "@/challenge/challenge-inputs";
import type { CreateChallengeResult } from "@/challenge/compose-challenge.server";
import type {
	CreateChallengeFromResult,
	EarlierChallenge,
	MissingReason,
	PresetsRead,
	ResolvedPreset,
	SkippedRow,
} from "@/challenge/start-challenge.server";
import {
	DateRangeField,
	rangeControl,
} from "@/components/form/date-range-field";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { challengeRefusal, SAVE_FAILED } from "./challenge-refusals";
import { rangeLabel } from "./format";

export type NewChallenge = z.output<typeof createChallengeInput>;
export type StartFrom = z.output<typeof createChallengeFromInput>;

export interface NewChallengeDialogProps {
	/** the posters against today's catalogue, and the unit's own challenges */
	presets: PresetsRead;
	/** from scratch: on ok the caller moves on to compose it; the dialog only draws a refusal */
	onCreate: (values: NewChallenge) => Promise<CreateChallengeResult>;
	/**
	 * from a poster or an earlier challenge: on ok with nothing skipped the caller moves on to
	 * compose it; a skipped poster line or a refusal is the dialog's to draw
	 */
	onStartFrom: (draft: StartFrom) => Promise<CreateChallengeFromResult>;
	/** the new challenge's composer, carrying `children` as its text, so this stays router-free */
	composerLink: (challengeId: string, children: ReactNode) => ReactElement;
	onOpenChange: (open: boolean) => void;
}

type Source =
	| { kind: "preset"; preset: ResolvedPreset }
	| { kind: "earlier"; challenge: EarlierChallenge };

type Step =
	/** `landOn` is the choice focus goes back to, after Back */
	| { at: "choose"; landOn: string | null }
	| { at: "scratch" }
	| { at: "from"; source: Source }
	| { at: "started"; id: string; title: string; skipped: SkippedRow[] };

const SCRATCH = "scratch";

const keyOf = (source: Source) =>
	source.kind === "preset" ? source.preset.id : source.challenge.id;

const rowCount = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`;

const GONE: Record<MissingReason, string> = {
	unknown_activity: "its activity is gone",
	unknown_variant: "a detail it names is gone from its activity",
};

// a stable ref: an inline one would detach and attach on every render and pull focus back each time
const focusOnMount = (node: HTMLElement | null) => node?.focus();

/**
 * the one door into a new challenge: a poster, one of the unit's own to copy, or nothing at all.
 * a source asks for a title and dates before it starts; scratch is the plain create
 */
export function NewChallengeDialog({
	presets,
	onCreate,
	onStartFrom,
	composerLink,
	onOpenChange,
}: NewChallengeDialogProps) {
	const [step, setStep] = useState<Step>({ at: "choose", landOn: null });
	const choose = (landOn: string) => setStep({ at: "choose", landOn });

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="flex max-h-(--dialog-max-h) flex-col gap-0 p-0 sm:max-w-(--dialog-w)"
			>
				<DialogHeader className="flex-none px-6 pt-6 pr-12 pb-4.5 shadow-(--divider-bottom)">
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">New challenge</span>
					</DialogTitle>
				</DialogHeader>
				{step.at === "choose" ? (
					<Choose
						landOn={step.landOn}
						onPick={(source) => setStep({ at: "from", source })}
						onScratch={() => setStep({ at: "scratch" })}
						presets={presets}
					/>
				) : step.at === "scratch" ? (
					<ScratchForm onBack={() => choose(SCRATCH)} onCreate={onCreate} />
				) : step.at === "from" ? (
					<StartForm
						onBack={() => choose(keyOf(step.source))}
						onStartFrom={onStartFrom}
						onStarted={(started) => setStep({ at: "started", ...started })}
						source={step.source}
					/>
				) : (
					<Started
						composerLink={composerLink}
						id={step.id}
						skipped={step.skipped}
						title={step.title}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

function Choose({
	presets,
	landOn,
	onPick,
	onScratch,
}: {
	presets: PresetsRead;
	landOn: string | null;
	onPick: (source: Source) => void;
	onScratch: () => void;
}) {
	const ids = useId();
	return (
		<>
			<div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
				<section
					aria-labelledby={`${ids}-existing`}
					className="flex flex-col gap-3"
				>
					<h3 className="font-display text-row-title" id={`${ids}-existing`}>
						Start from existing
					</h3>
					<ul className="overflow-hidden rounded-md frame">
						{presets.posters.map((preset) => (
							<Choice
								count={rowCount(preset.rows.length)}
								focus={landOn === preset.id}
								key={preset.id}
								leftOut={preset.leftOut}
								meta={preset.description}
								onPick={() => onPick({ kind: "preset", preset })}
								title={preset.title}
							/>
						))}
						{presets.earlier.map((challenge) => (
							<Choice
								count={rowCount(challenge.rowCount)}
								focus={landOn === challenge.id}
								key={challenge.id}
								leftOut={[]}
								meta={rangeLabel(challenge.startDate, challenge.endDate, {
									year: true,
								})}
								onPick={() => onPick({ kind: "earlier", challenge })}
								title={challenge.title}
							/>
						))}
					</ul>
				</section>
			</div>
			<DialogFooter className="flex-none flex-row justify-end px-6 pt-4.5 pb-6 shadow-[inset_0_1px_0_0_var(--border-default)]">
				<Button
					autoFocus={landOn === SCRATCH}
					className="h-10 border-input px-4"
					onClick={onScratch}
					type="button"
					variant="outline"
				>
					Start from scratch
				</Button>
			</DialogFooter>
		</>
	);
}

/** one source to start from; the whole row is the press, and what it says of itself describes it */
function Choice({
	title,
	meta,
	count,
	leftOut,
	focus,
	onPick,
}: {
	title: string;
	meta: string;
	count: string;
	/** poster lines no row can express, each with why */
	leftOut: string[];
	/** focus lands here on the way back from this source's form */
	focus: boolean;
	onPick: () => void;
}) {
	const ids = useId();
	return (
		<li className="relative flex min-h-16 items-center gap-3 px-4 py-2.5 not-last:shadow-(--divider-bottom) hover:bg-muted has-[:focus-visible]:shadow-(--ring-focus-inset)">
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="flex items-baseline gap-3">
					{/* the press covers the row, so the whole line is the target */}
					<button
						aria-describedby={
							leftOut.length > 0
								? `${ids}-meta ${ids}-count ${ids}-left`
								: `${ids}-meta ${ids}-count`
						}
						className="min-w-0 flex-1 text-left text-row-title outline-none after:absolute after:inset-0"
						onClick={onPick}
						ref={focus ? focusOnMount : undefined}
						type="button"
					>
						{title}
					</button>
					<span
						className="shrink-0 text-note text-muted-foreground"
						id={`${ids}-count`}
					>
						{count}
					</span>
				</span>
				<span className="text-note text-muted-foreground" id={`${ids}-meta`}>
					{meta}
				</span>
				{leftOut.length > 0 ? (
					<span
						className="flex flex-col gap-0.5 pt-1 text-note text-muted-foreground"
						id={`${ids}-left`}
					>
						<span>Not on this preset:</span>
						<ul className="flex list-disc flex-col gap-0.5 pl-4">
							{leftOut.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					</span>
				) : null}
			</span>
			<ChevronRightIcon
				aria-hidden="true"
				className="size-4 shrink-0 text-muted-foreground"
			/>
		</li>
	);
}

/** the title and the dates both forms ask for */
function DraftFields({
	errors,
	title,
	dates,
	ids,
}: {
	errors: FieldErrors<Pick<StartFrom, keyof NewChallenge>>;
	title: UseFormRegisterReturn;
	dates: ReturnType<typeof rangeControl>;
	ids: string;
}) {
	const id = `${ids}-title`;
	const error = errors.title?.message;
	return (
		<FieldGroup className="gap-4.5">
			<Field className="gap-1.5" data-invalid={error ? true : undefined}>
				<FieldLabel htmlFor={id}>Title</FieldLabel>
				<Input
					{...title}
					aria-describedby={error ? `${id}-error` : undefined}
					aria-invalid={error ? true : undefined}
					autoComplete="off"
					autoFocus
					className={cn("h-10 w-full px-3", invalidControl)}
					id={id}
				/>
				{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
			</Field>
			{/* inline: a popover off a dialog would float over a floating surface */}
			<DateRangeField
				{...dates}
				error={errors.startDate?.message ?? errors.endDate?.message}
				label="How long does this challenge run?"
				mode="inline"
			/>
		</FieldGroup>
	);
}

function Footer({
	onBack,
	refusal,
	refusalId,
	children,
}: {
	onBack: () => void;
	refusal: string | undefined;
	refusalId: string;
	children: ReactNode;
}) {
	return (
		<DialogFooter className="flex-none flex-row flex-wrap items-center justify-end gap-2 px-6 pt-4.5 pb-6 shadow-[inset_0_1px_0_0_var(--border-default)] sm:justify-end">
			<div className="mr-auto empty:sr-only" role="alert">
				{refusal ? <FieldMessage id={refusalId}>{refusal}</FieldMessage> : null}
			</div>
			<Button
				className="h-10 border-input px-4.5"
				onClick={onBack}
				type="button"
				variant="outline"
			>
				Back
			</Button>
			{children}
		</DialogFooter>
	);
}

/** a title and two dates is all a challenge needs to exist; its rows and members are composed after */
function ScratchForm({
	onCreate,
	onBack,
}: {
	onCreate: NewChallengeDialogProps["onCreate"];
	onBack: () => void;
}) {
	const ids = useId();
	const { register, control, handleSubmit, setError, clearErrors, formState } =
		useForm<NewChallenge>({
			resolver: zodResolver(createChallengeInput),
			defaultValues: { title: "", startDate: "", endDate: "" },
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);
	const edited = () => {
		if (errors.root) clearErrors("root");
	};
	// registered ahead of the dates, so a failed submit focuses the title first
	const title = register("title");
	const starts = useController({ control, name: "startDate" });
	const ends = useController({ control, name: "endDate" });

	const save = handleSubmit(async (values) => {
		try {
			const result = await onCreate(values);
			if (!result.ok) setError("root", { message: challengeRefusal(result) });
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	return (
		<SaveForm
			className="min-h-0 flex-1 gap-0"
			held={held}
			onEdit={edited}
			onSubmit={save}
		>
			<div className="min-h-0 flex-1 overflow-y-auto p-6">
				<DraftFields
					dates={rangeControl(starts.field, ends.field, edited)}
					errors={errors}
					ids={ids}
					title={title}
				/>
			</div>
			<Footer
				onBack={onBack}
				refusal={errors.root?.message}
				refusalId={`${ids}-root`}
			>
				<SaveButton
					held={held}
					label="Create challenge"
					refusalId={errors.root ? `${ids}-root` : undefined}
					saved={false}
					saving={isSubmitting}
					savingLabel="Creating…"
				/>
			</Footer>
		</SaveForm>
	);
}

/** the source's title to start from; the um dates it, and may rename it */
function StartForm({
	source,
	onStartFrom,
	onStarted,
	onBack,
}: {
	source: Source;
	onStartFrom: NewChallengeDialogProps["onStartFrom"];
	onStarted: (started: {
		id: string;
		title: string;
		skipped: SkippedRow[];
	}) => void;
	onBack: () => void;
}) {
	const ids = useId();
	const from =
		source.kind === "preset"
			? { title: source.preset.title, source: { preset: source.preset.id } }
			: {
					title: source.challenge.title,
					source: { challengeId: source.challenge.id },
				};
	const missing =
		source.kind === "preset"
			? source.preset.rows.filter((row) => row.missing !== null)
			: [];
	const { register, control, handleSubmit, setError, clearErrors, formState } =
		useForm<StartFrom>({
			resolver: zodResolver(createChallengeFromInput),
			// the source rides in the values unregistered, so the endpoint's own validator checks the lot
			defaultValues: { ...from, startDate: "", endDate: "" },
		});
	const { errors, isSubmitting } = formState;
	const edited = () => {
		if (errors.root) clearErrors("root");
	};
	// registered ahead of the dates, so a failed submit focuses the title first
	const title = register("title");
	const starts = useController({ control, name: "startDate" });
	const ends = useController({ control, name: "endDate" });

	const start = handleSubmit(async (values) => {
		try {
			const result = await onStartFrom(values);
			if (!result.ok)
				setError("root", {
					message:
						result.reason === "unknown_challenge"
							? "That challenge is gone. Go back and pick another."
							: challengeRefusal(result),
				});
			else if (result.skipped.length > 0)
				onStarted({
					id: result.id,
					title: values.title,
					skipped: result.skipped,
				});
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	return (
		<SaveForm
			className="min-h-0 flex-1 gap-0"
			held={isSubmitting}
			onEdit={edited}
			onSubmit={start}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-6">
				<div className="flex flex-col gap-0.5">
					<h3 className="font-display text-row-title">From “{from.title}”</h3>
					<p className="text-note text-muted-foreground">
						Its rows, goal and prize come with it. The dates and members are
						yours to set.
					</p>
				</div>
				{missing.length > 0 ? (
					<div className="flex flex-col gap-1 rounded-md bg-muted px-4 py-3 text-note">
						<p>
							{missing.length === 1
								? "This poster line won’t be copied: your unit deleted what it counts."
								: `These ${missing.length} poster lines won’t be copied: your unit deleted what they count.`}
						</p>
						<ul className="flex list-disc flex-col gap-0.5 pl-4">
							{missing.map((row) => (
								<li key={row.name}>{row.name}</li>
							))}
						</ul>
					</div>
				) : null}
				<DraftFields
					dates={rangeControl(starts.field, ends.field, edited)}
					errors={errors}
					ids={ids}
					title={title}
				/>
			</div>
			<Footer
				onBack={onBack}
				refusal={errors.root?.message}
				refusalId={`${ids}-root`}
			>
				<SaveButton
					held={isSubmitting}
					label="Start challenge"
					refusalId={errors.root ? `${ids}-root` : undefined}
					saved={false}
					saving={isSubmitting}
					savingLabel="Starting…"
				/>
			</Footer>
		</SaveForm>
	);
}

/** a start that left poster lines out stays to say which, since the composer would not */
function Started({
	id,
	title,
	skipped,
	composerLink,
}: {
	id: string;
	title: string;
	skipped: SkippedRow[];
	composerLink: NewChallengeDialogProps["composerLink"];
}) {
	return (
		<>
			<div
				className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-6 outline-none"
				ref={focusOnMount}
				tabIndex={-1}
			>
				<p className="text-ui">
					“{title}” is started without{" "}
					{skipped.length === 1
						? "one poster line"
						: `${skipped.length} poster lines`}
					, because your unit deleted what{" "}
					{skipped.length === 1 ? "it counts" : "they count"}:
				</p>
				<ul className="flex list-disc flex-col gap-1 pl-4 text-ui">
					{skipped.map((row) => (
						<li key={row.name}>
							{row.name}: {GONE[row.reason]}
						</li>
					))}
				</ul>
				<p className="text-note text-muted-foreground">
					Add rows in their place and its members in Edit challenge.
				</p>
			</div>
			<DialogFooter className="flex-none flex-row justify-end gap-2 px-6 pt-4.5 pb-6 shadow-[inset_0_1px_0_0_var(--border-default)]">
				<DialogClose asChild>
					<Button
						className="h-10 border-input px-4.5"
						type="button"
						variant="outline"
					>
						Close
					</Button>
				</DialogClose>
				<Button asChild className="h-10 px-4.5">
					{composerLink(id, "Edit challenge")}
				</Button>
			</DialogFooter>
		</>
	);
}
