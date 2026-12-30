import { PencilIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import type { ClientStep } from "@/activity/funnels";
import type { ClientPage, ClientPageMove } from "@/clients/clients.server";
import { dangerGhost } from "@/components/danger-press";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
	type ClientDetailsEntry,
	ClientDetailsFields,
	DateField,
	detailsEntry,
	type Refusal,
	umTag,
	useClientDetailsForm,
	type WriteOutcome,
} from "./client-form-fields";
import {
	ClientSheetContent,
	outcomeOf,
	RefusalSlot,
	SheetFoot,
	SheetHead,
	textPress,
	WhenAndWith,
} from "./client-sheet";
import { shortDateLineLabel } from "./format";

/** the word a step reads as once it is behind the client; the list's own status words */
export const STEP_DONE: Record<ClientStep, string> = {
	presented: "Presented",
	closed: "Closed",
	submitted: "Submitted",
};

/**
 * the press a step the client has not reached offers, as the drawn board words it. each is its own
 * action: pressing *Submit* records a submission and nothing before it
 */
const STEP_ACTION: Record<ClientStep, string> = {
	presented: "Presentation",
	closed: "Close",
	submitted: "Submit",
};

const STEP_PRESS = cn(
	"flex min-h-11 items-center self-start rounded-lg bg-card px-3.5 text-ui shadow-(--ring-default) outline-none",
	"hover:bg-muted focus-visible:shadow-(--ring-focus)",
);

// the press sits on its step's title line: the negative block margin keeps the 44px target from
// growing that line past the title's own height, and it joins the line's baseline
const CORRECTION_PRESS = cn(textPress, "group -my-3 gap-1.5 self-baseline");

export interface ClientStepSheetProps {
	step: ClientStep;
	/** the move already made on this step, or null while it is a press the agent has not made */
	move: ClientPageMove | null;
	client: ClientPage;
	/** manila yyyy-mm-dd: the day each sheet opens on, and the latest one it offers */
	today: string;
	onPresent: (entry: {
		date: string;
		helpedBy?: string;
		details: ClientDetailsEntry;
	}) => Promise<WriteOutcome>;
	onMove: (entry: { step: ClientStep; date: string }) => Promise<WriteOutcome>;
	onCorrectMove: (correction: {
		activityId: string;
		date: string;
		helpedBy?: string;
	}) => Promise<WriteOutcome>;
	onRemoveMove: (activityId: string) => Promise<WriteOutcome>;
}

/**
 * one step of a client's path, as the thing the agent presses on it. the trigger is the same
 * element whether the step is still to be recorded or already behind them — the status is derived
 * from the moves, so only the fresh read can change what the press says, and a trigger that
 * survived the write is one focus comes back to.
 */
export function ClientStepSheet({
	step,
	move,
	client,
	today,
	onPresent,
	onMove,
	onCorrectMove,
	onRemoveMove,
}: ClientStepSheetProps) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);

	return (
		<Sheet onOpenChange={setOpen} open={open}>
			<SheetTrigger asChild>
				{move === null ? (
					<button className={STEP_PRESS} type="button">
						{STEP_ACTION[step]}
					</button>
				) : (
					<button className={CORRECTION_PRESS} type="button">
						{/* the visible line is the date, so the name has to carry the act and contain it */}
						<span className="sr-only">Correct {STEP_DONE[step]},</span>{" "}
						<MoveDate
							className="text-foreground group-hover:text-(--slate-600)"
							date={move.date}
						/>
						<PencilIcon
							aria-hidden="true"
							className="size-3 shrink-0 text-muted-foreground"
						/>
					</button>
				)}
			</SheetTrigger>
			<ClientSheetContent>
				{/* mounted only while open, so every opening starts from the page's own fresh read */}
				{move !== null ? (
					<CorrectBody
						um={step === "presented" ? client.um : null}
						move={move}
						onCorrectMove={onCorrectMove}
						onDone={close}
						onRemoveMove={onRemoveMove}
						step={step}
						today={today}
					/>
				) : step === "presented" ? (
					<PresentBody
						client={client}
						onDone={close}
						onPresent={onPresent}
						today={today}
					/>
				) : (
					<MoveBody onDone={close} onMove={onMove} step={step} today={today} />
				)}
			</ClientSheetContent>
		</Sheet>
	);
}

/**
 * a finished step: its word with the day on the same line, and who the agent was with on its own
 * line below — the day is what the reader came for, and the tag is a second fact about it
 */
export function MoveFacts({
	step,
	date,
	helperName,
}: {
	step: ClientStep;
	/** the day, as read-only text or as the press that corrects it */
	date: ReactNode;
	helperName: string | null;
}) {
	return (
		<>
			<span className="flex flex-wrap items-baseline gap-x-2">
				<span className="text-row-title">{STEP_DONE[step]}</span>
				{date}
			</span>
			{helperName === null ? null : (
				<span className="text-caption font-regular text-(--text-placeholder)">
					with {helperName}
				</span>
			)}
		</>
	);
}

export function MoveDate({
	date,
	className,
}: {
	date: string;
	/** tint override when rendered inside the correction press */
	className?: string;
}) {
	return (
		<span
			className={cn(
				"text-caption font-regular text-muted-foreground",
				className,
			)}
		>
			{shortDateLineLabel(date)}
		</span>
	);
}

/**
 * *Presentation*: one press, and it takes three things after the fact — the day, who the agent was
 * with, and what they learned about the client. the details are written first and separately, so a
 * day the write turns down still leaves them recorded (`useClientActions`)
 */
function PresentBody({
	client,
	today,
	onPresent,
	onDone,
}: {
	client: ClientPage;
	today: string;
	onPresent: ClientStepSheetProps["onPresent"];
	onDone: () => void;
}) {
	const idBase = useId();
	const refusalId = `${idBase}-refusal`;
	const dateBox = useRef<HTMLInputElement>(null);
	const umBox = useRef<HTMLInputElement>(null);
	const firstJob = useRef<HTMLButtonElement>(null);
	const [date, setDate] = useState(today);
	const [withUm, setWithUm] = useState(false);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const form = useClientDetailsForm(client);
	const { isSubmitting } = form.formState;

	const pickDay = (next: string) => {
		setDate(next);
		setRefusal(null);
	};

	const save = form.handleSubmit(async (values) => {
		setRefusal(null);
		const refused = await outcomeOf(() =>
			onPresent({
				date,
				helpedBy: umTag(client.um, withUm),
				details: detailsEntry(values),
			}),
		);
		if (refused === null) return onDone();
		setRefusal(refused);
		if (refused.at === "date") dateBox.current?.focus();
		if (refused.at === "um") umBox.current?.focus();
		if (refused.at === "job") firstJob.current?.focus();
	});

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			noValidate
			onSubmit={(event: FormEvent<HTMLFormElement>) => {
				// a press with the alias emptied runs the pass anyway: it is what puts the wording
				// on the box and the focus in it. only a press in flight is dropped
				if (isSubmitting) {
					event.preventDefault();
					return;
				}
				void save(event);
			}}
		>
			<SheetHead title={STEP_DONE.presented} />
			<ScrollFade className="min-h-0 flex-1 px-4">
				<div className="flex flex-col gap-4.5 pb-4.5">
					<WhenAndWith
						day={date}
						dayBox={dateBox}
						idBase={idBase}
						onDay={pickDay}
						onWithUm={setWithUm}
						refusal={refusal}
						refusalId={refusalId}
						today={today}
						um={client.um}
						umBox={umBox}
						withUm={withUm}
					/>
					<ClientDetailsFields
						form={form}
						idBase={idBase}
						jobRef={firstJob}
						occupations={client.occupations}
						refusalId={refusal?.at === "job" ? refusalId : undefined}
					/>
					<RefusalSlot at="job" id={refusalId} refusal={refusal} />
				</div>
			</ScrollFade>
			<SheetFoot
				held={isSubmitting}
				label="Save"
				refusal={refusal}
				refusalId={refusalId}
				saving={isSubmitting}
			/>
		</form>
	);
}

/** *Close* and *Submit*: each its own press on a step the client has not reached, each dated */
function MoveBody({
	step,
	today,
	onMove,
	onDone,
}: {
	step: ClientStep;
	today: string;
	onMove: ClientStepSheetProps["onMove"];
	onDone: () => void;
}) {
	const idBase = useId();
	const refusalId = `${idBase}-refusal`;
	const dateId = `${idBase}-date`;
	const dateBox = useRef<HTMLInputElement>(null);
	const [date, setDate] = useState(today);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const [saving, setSaving] = useState(false);

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving) return;
		setSaving(true);
		setRefusal(null);
		const refused = await outcomeOf(() => onMove({ step, date }));
		setSaving(false);
		if (refused === null) return onDone();
		setRefusal(refused);
		if (refused.at === "date") dateBox.current?.focus();
	};

	return (
		<form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={save}>
			<SheetHead title={STEP_DONE[step]} />
			<div className="flex flex-col gap-1.5 px-4 pb-4.5">
				<DateField
					id={dateId}
					onChange={(next) => {
						setDate(next);
						setRefusal(null);
					}}
					ref={dateBox}
					refusalId={refusal?.at === "date" ? refusalId : undefined}
					today={today}
					value={date}
				/>
				<RefusalSlot at="date" id={refusalId} refusal={refusal} />
			</div>
			<SheetFoot
				held={saving}
				label="Save"
				refusal={refusal}
				refusalId={refusalId}
				saving={saving}
			/>
		</form>
	);
}

/**
 * a move inside the open month, fixed. a correction supersedes the original rather than erasing it
 * (`correctClientMoveAs`), and a step pressed by mistake comes back off with *Remove* and can then
 * be pressed again
 */
function CorrectBody({
	step,
	move,
	today,
	um,
	onCorrectMove,
	onRemoveMove,
	onDone,
}: {
	step: ClientStep;
	move: ClientPageMove;
	today: string;
	/** null on anything but a presentation: nothing else on a client credits the um */
	um: ClientPage["um"];
	onCorrectMove: ClientStepSheetProps["onCorrectMove"];
	onRemoveMove: ClientStepSheetProps["onRemoveMove"];
	onDone: () => void;
}) {
	const idBase = useId();
	const refusalId = `${idBase}-refusal`;
	const dateBox = useRef<HTMLInputElement>(null);
	const umBox = useRef<HTMLInputElement>(null);
	// a tag naming anyone but the um starts unticked, so saving clears it
	const [date, setDate] = useState(move.date);
	const [withUm, setWithUm] = useState(
		um !== null && move.helpedBy === um.agentCode,
	);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const [running, setRunning] = useState<"fix" | "remove" | null>(null);
	// a correction that changes nothing is a write with nothing to write
	const changed =
		date !== move.date || (umTag(um, withUm) ?? null) !== move.helpedBy;

	const pickDay = (next: string) => {
		setDate(next);
		setRefusal(null);
	};

	const run = async (
		which: "fix" | "remove",
		write: () => Promise<WriteOutcome>,
	) => {
		setRunning(which);
		setRefusal(null);
		const refused = await outcomeOf(write);
		setRunning(null);
		if (refused === null) return onDone();
		setRefusal(refused);
		if (refused.at === "date") dateBox.current?.focus();
		if (refused.at === "um") umBox.current?.focus();
	};

	const fix = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (running !== null || !changed) return;
		void run("fix", () =>
			onCorrectMove({
				activityId: move.activityId,
				date,
				helpedBy: umTag(um, withUm),
			}),
		);
	};

	return (
		<form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={fix}>
			<SheetHead title={STEP_DONE[step]} />
			<div className="px-4 pb-4.5">
				<WhenAndWith
					day={date}
					dayBox={dateBox}
					idBase={idBase}
					onDay={pickDay}
					onWithUm={setWithUm}
					refusal={refusal}
					refusalId={refusalId}
					today={today}
					um={um}
					umBox={umBox}
					withUm={withUm}
				/>
			</div>
			<SheetFoot
				held={running !== null || !changed}
				label="Save"
				refusal={refusal}
				refusalId={refusalId}
				saving={running === "fix"}
			>
				<Button
					aria-busy={running === "remove"}
					aria-describedby={refusal?.at === "press" ? refusalId : undefined}
					aria-disabled={running !== null}
					className={cn(
						"h-11 self-center aria-disabled:opacity-(--overlay-disabled)",
						dangerGhost,
					)}
					onClick={() => {
						if (running !== null) return;
						void run("remove", () => onRemoveMove(move.activityId));
					}}
					type="button"
					variant="destructive"
				>
					<span className="text-ui font-medium">
						{running === "remove"
							? "Removing…"
							: `Remove ${STEP_DONE[step].toLowerCase()}`}
					</span>
				</Button>
			</SheetFoot>
		</form>
	);
}
