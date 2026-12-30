import {
	ArrowLeftIcon,
	ChevronRightIcon,
	PlusIcon,
	SearchIcon,
	XIcon,
} from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, useId, useRef, useState } from "react";
import type {
	CatalogueActivity,
	CatalogueCategory,
} from "@/activity/catalogue.server";
import {
	PRACTICE_MEETING,
	PRACTICE_MEETING_WITH_A_SENIOR_AGENT,
} from "@/activity/funnels";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@/components/ui/input-group";
import {
	Sheet,
	SheetClose,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { openMonthStart } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import { HomePress } from "./home-press";

/** one of the agent's own activities, as the sheet submits it: a variant per axis it asks about */
export interface LogActivityEntry {
	date: string;
	activityTypeId: string;
	variantIds: string[];
	/** the agent credited for a practice meeting; absent is the meeting nobody is tagged on */
	helpedBy?: string;
}

/**
 * why the write turned the day down. the server's own reason union is wider than this, so the
 * wording is looked up rather than switched on — an unnamed reason reads as a save that didn't land
 */
export type LogProblem = "closed_month" | "future_day" | "unavailable";

export type LogOutcome = { ok: true } | { ok: false; problem: LogProblem };

const PROBLEM_WORDING: Record<LogProblem, string> = {
	closed_month:
		"That month is closed. Log days in this month, and last month's up to the 5th.",
	future_day: "That day hasn't started. Log today or a day before it.",
	unavailable: "That didn't save. Try again.",
};

/** the press the sheet turned down itself: a question the activity asks still has no answer */
const UNANSWERED = "Answer every question before you save.";

/** the two the date control caused, and so the two it is marked for */
const DATE_PROBLEMS: ReadonlySet<string> = new Set([
	"closed_month",
	"future_day",
]);

export interface LogActivitySheetProps {
	/** the activities the agent records themselves, in the um's category order */
	loggable: CatalogueCategory[];
	/** the manila day the sheet opens on, and the latest day it offers */
	today: string;
	/**
	 * who a practice meeting may credit, in the order the unit's own list gives them: its licensed
	 * seats by name. empty on a one-seat unit, and the control is then simply absent
	 */
	helpers: HelperChoice[];
	/**
	 * writes one activity. it resolves with the write's own answer rather than throwing, so the
	 * refusal is drawn where the day was picked instead of taking the screen down
	 */
	onLog(entry: LogActivityEntry): Promise<LogOutcome>;
	className?: string;
}

/**
 * *Log activity* on Home: the short list of what the agent logs themselves, grouped by the unit's
 * categories, and a variant per axis the chosen one asks about. Home's own press is the sheet's
 * trigger, so every close hands focus back to it.
 */
export function LogActivitySheet({
	loggable,
	today,
	helpers,
	onLog,
	className,
}: LogActivitySheetProps) {
	const [open, setOpen] = useState(false);

	return (
		<Sheet onOpenChange={setOpen} open={open}>
			<SheetTrigger asChild>
				<HomePress className={className} icon={PlusIcon} label="Log activity" />
			</SheetTrigger>
			{/* capped and centred past a phone: uncapped, Day would sit a screen away from its own box */}
			<BottomSheetContent aria-describedby={undefined} compactWhenShort>
				{/* mounted only while open, so every opening starts back at the list */}
				<SheetBody
					helpers={helpers}
					loggable={loggable}
					onDone={() => setOpen(false)}
					onLog={onLog}
					today={today}
				/>
			</BottomSheetContent>
		</Sheet>
	);
}

interface Picked {
	category: CatalogueCategory;
	activity: CatalogueActivity;
}

function SheetBody({
	loggable,
	today,
	helpers,
	onLog,
	onDone,
}: Omit<LogActivitySheetProps, "className"> & { onDone: () => void }) {
	const [picked, setPicked] = useState<Picked | null>(null);

	return picked === null ? (
		<ActivityList loggable={loggable} onPick={setPicked} />
	) : (
		<ActivityForm
			helpers={helpers}
			onBack={() => setPicked(null)}
			onDone={onDone}
			onLog={onLog}
			picked={picked}
			today={today}
		/>
	);
}

const LIST_ROW = cn(
	"flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none",
	"not-last:shadow-(--divider-bottom) hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
);

/**
 * one seat in the who-helped list. chosen reads as the solid fill the axis pills use, so the sheet
 * carries one selected treatment and the row needs no tick of its own
 */
const HELPER_ROW = cn(
	"flex min-h-12 w-full items-center px-3 py-2 text-left text-ui outline-none",
	"not-last:shadow-(--divider-bottom) hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
	"aria-checked:bg-primary aria-checked:text-primary-foreground",
);

/**
 * the untagged meeting as a row of its own, which is how a tag comes back off. the space is
 * load-bearing: `agentCodeInput` refuses one, so no code the save could carry collides with this
 */
const NOBODY = "nobody tagged";

/** what the agent may log, grouped as the um composed it; a category holding none is never sent */
function ActivityList({
	loggable,
	onPick,
}: {
	loggable: CatalogueCategory[];
	onPick: (picked: Picked) => void;
}) {
	const idBase = useId();

	return (
		<>
			<div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3 short:pb-1.5">
				<SheetTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="font-display text-h4">Log activity</span>
				</SheetTitle>
				<SheetClose asChild>
					<Button className="-mr-2.5 size-11" size="icon-lg" variant="ghost">
						<XIcon className="size-5" />
						<span className="sr-only">Close</span>
					</Button>
				</SheetClose>
			</div>
			<ScrollFade className="min-h-0 flex-1">
				{loggable.map((category) => (
					<div key={category.id}>
						<h3 className="px-4 pt-3.5 pb-1.5 text-tab font-bold text-muted-foreground uppercase">
							{category.name}
						</h3>
						{category.activities.map((activity) => {
							const nameId = `${idBase}-${activity.id}`;
							const offersId = `${nameId}-offers`;
							const offers = firstAxisNames(activity);
							return (
								<button
									aria-describedby={offers === "" ? undefined : offersId}
									aria-labelledby={nameId}
									className={LIST_ROW}
									key={activity.id}
									onClick={() => onPick({ category, activity })}
									type="button"
								>
									<span className="flex min-w-0 flex-1 flex-col">
										<span className="text-row-title" id={nameId}>
											{activity.name}
										</span>
										{offers === "" ? null : (
											<span
												className="text-caption font-regular text-muted-foreground"
												id={offersId}
											>
												{offers}
											</span>
										)}
									</span>
									<ChevronRightIcon
										aria-hidden="true"
										className="size-4 shrink-0 text-(--text-placeholder)"
									/>
								</button>
							);
						})}
					</div>
				))}
			</ScrollFade>
		</>
	);
}

/**
 * what a row says it offers: the first question's answers, which is the whole of what most
 * activities ask. an activity with no variants offers nothing to name
 */
function firstAxisNames(activity: CatalogueActivity): string {
	const first = activity.axes.at(0);
	return first === undefined
		? ""
		: first.variants.map((variant) => variant.name).join(", ");
}

/**
 * the chosen activity: a variant per axis it asks about, the day it lands on, and the press. the
 * day is the only thing the write can turn down that a person caused, and it is marked at the
 * control that picked it
 */
function ActivityForm({
	picked: { category, activity },
	today,
	helpers,
	onLog,
	onDone,
	onBack,
}: {
	picked: Picked;
	today: string;
	helpers: HelperChoice[];
	onLog(entry: LogActivityEntry): Promise<LogOutcome>;
	onDone: () => void;
	onBack: () => void;
}) {
	const idBase = useId();
	// on the sheet's own heading rather than on SheetTitle: radix owns that id and names the dialog with it
	const nameId = `${idBase}-name`;
	const dateId = `${idBase}-date`;
	const helperId = `${idBase}-helper`;
	const refusalId = `${idBase}-refusal`;
	const dateBox = useRef<HTMLInputElement>(null);
	// the first choice of each axis: where a press held on that axis puts the focus
	const firstChoice = useRef<(HTMLButtonElement | null)[]>([]);
	const [date, setDate] = useState(today);
	const [chosen, setChosen] = useState<string[]>(() =>
		activity.axes.map(() => ""),
	);
	const [helper, setHelper] = useState(NOBODY);
	const [query, setQuery] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [missing, setMissing] = useState(false);
	const [saving, setSaving] = useState(false);
	// only a practice meeting credits anyone off this path, and the write checks the same list; the
	// list waits for the senior-agent choice, keyed by id since the um can rename a variant
	const asksHelper =
		activity.id === PRACTICE_MEETING &&
		chosen.includes(PRACTICE_MEETING_WITH_A_SENIOR_AGENT) &&
		helpers.length > 0;
	/**
	 * stacked under the questions, the picker opens a question below the fold, and a short sheet
	 * has no height to give it: the two blocks take a column each there instead, so the search box
	 * and its first rows open at the top of one. the pane asking only questions keeps the stack
	 */
	const sideBySide = asksHelper && activity.axes.length > 0;

	// the axis a held press is waiting on, or -1 once every question has an answer
	const unanswered = chosen.indexOf("");
	const held = saving || unanswered !== -1;
	const needle = query.trim().toLowerCase();
	// the tagged seat is exempt from the filter: a row the list stops drawing is one the save still sends
	const shown = helpers.filter(
		(choice) =>
			choice.agentCode === helper || choice.name.toLowerCase().includes(needle),
	);
	const atDate = problem !== null && DATE_PROBLEMS.has(problem);
	const reason = problem === null ? null : refusalWording(problem);

	const answer = (index: number, variantId: string) => {
		// radix clears a single group when its checked item is pressed again; an axis has to keep an answer
		if (variantId === "") return;
		setMissing(false);
		const next = chosen.map((had, at) => (at === index ? variantId : had));
		setChosen(next);
		// a tag left behind a hidden list would still be sent
		if (!next.includes(PRACTICE_MEETING_WITH_A_SENIOR_AGENT)) setHelper(NOBODY);
	};

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving) return;
		if (unanswered !== -1) {
			setMissing(true);
			firstChoice.current[unanswered]?.focus();
			return;
		}
		setSaving(true);
		try {
			const outcome = await onLog({
				date,
				activityTypeId: activity.id,
				variantIds: chosen,
				// nobody tagged is a practice meeting all the same, so the absence is what is sent
				helpedBy: helper === NOBODY ? undefined : helper,
			});
			// the day's own figures are Home's to re-read; there is nothing left to confirm here
			if (outcome.ok) return onDone();
			setProblem(outcome.problem);
			if (DATE_PROBLEMS.has(outcome.problem)) dateBox.current?.focus();
		} catch {
			setProblem("unavailable");
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={save}>
			<div className="flex shrink-0 items-center gap-1 px-4 pb-3 short:pb-1.5">
				<Button
					className="-ml-3 size-11 shrink-0"
					onClick={onBack}
					size="icon-lg"
					type="button"
					variant="ghost"
				>
					<ArrowLeftIcon className="size-5" />
					<span className="sr-only">Back to the activity list</span>
				</Button>
				<SheetTitle className="min-w-0">
					<span className="font-display text-h4" id={nameId}>
						{activity.name}
					</span>
				</SheetTitle>
				<span className="ml-auto shrink-0 text-caption text-muted-foreground">
					{category.name}
				</span>
			</div>
			{activity.axes.length === 0 && !asksHelper ? null : (
				<ScrollFade
					className={cn(
						"flex min-h-0 flex-1 flex-col gap-4.5 px-4",
						sideBySide && "short:grid short:grid-cols-2",
					)}
				>
					{activity.axes.map((axis, index) => {
						const legendId = `${idBase}-axis-${index}`;
						const heldId = `${legendId}-held`;
						// the question a held press is waiting on, and so the one that words why
						const atAxis = missing && index === unanswered;
						return (
							<div
								className="flex flex-col gap-2"
								key={axis.axis ?? `${index}`}
							>
								{axis.axis === null ? null : (
									<span className="text-label" id={legendId}>
										{asQuestion(axis.axis)}
									</span>
								)}
								{/* block flow, so the region below costs no room and no gap while empty */}
								<div>
									<ToggleGroup.Root
										aria-describedby={atAxis ? heldId : undefined}
										aria-labelledby={axis.axis === null ? nameId : legendId}
										className="flex flex-wrap gap-1.5"
										onValueChange={(variantId) => answer(index, variantId)}
										type="single"
										value={chosen[index] ?? ""}
									>
										{axis.variants.map((variant, at) => (
											<ToggleGroup.Item
												className={choicePill}
												key={variant.id}
												ref={
													at === 0
														? (choice) => {
																firstChoice.current[index] = choice;
															}
														: undefined
												}
												value={variant.id}
											>
												{variant.name}
											</ToggleGroup.Item>
										))}
									</ToggleGroup.Root>
									{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
									<div role="alert">
										{atAxis ? (
											<div className="pt-1.5">
												<FieldMessage id={heldId}>{UNANSWERED}</FieldMessage>
											</div>
										) : null}
									</div>
								</div>
							</div>
						);
					})}
					{asksHelper ? (
						// the list takes what room the sheet has left, so forty seats grow the scroll
						// inside it rather than a row the phone can't hold. a short viewport has no room to
						// give, so both stop growing: the body is then the one scroller, where a second one
						// strands the picker below the fold and swallows the drag that would reach it
						<div className="flex min-h-0 flex-1 flex-col gap-2 short:col-start-2 short:row-start-1 short:min-w-0 short:flex-none">
							{/* the label and its gap are 28px of a scrollport short caps at 165px, which is
							    most of a helper row. hidden rather than dropped: aria-labelledby points
							    here, so the group keeps the name */}
							<span className="text-label short:sr-only" id={helperId}>
								Who helped
							</span>
							<InputGroup className="h-11 shrink-0">
								<InputGroupAddon>
									<SearchIcon aria-hidden="true" />
								</InputGroupAddon>
								<InputGroupInput
									aria-label="Find an agent"
									onChange={(event) => setQuery(event.target.value)}
									onKeyDown={(event) => {
										// the sole text box of a form submits it on Enter; the filter is
										// live and has nothing to send
										if (event.key === "Enter") event.preventDefault();
									}}
									placeholder="Search a name"
									// the browser's own clear, and a keyboard whose return key reads Search
									type="search"
									value={query}
								/>
							</InputGroup>
							<ScrollFade className="min-h-24 flex-1 rounded-md shadow-(--ring-default) short:flex-none">
								<ToggleGroup.Root
									aria-labelledby={helperId}
									// as on an axis, radix's clear-on-second-press is refused: the answer
									// is always one of the rows, and Nobody is the row that unsays a tag
									onValueChange={(next) => {
										if (next !== "") setHelper(next);
									}}
									type="single"
									value={helper}
								>
									<ToggleGroup.Item className={HELPER_ROW} value={NOBODY}>
										Nobody
									</ToggleGroup.Item>
									{shown.map((choice) => (
										<ToggleGroup.Item
											className={HELPER_ROW}
											key={choice.agentCode}
											value={choice.agentCode}
										>
											{choice.name}
										</ToggleGroup.Item>
									))}
								</ToggleGroup.Root>
								{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
								<div role="status">
									{shown.length === 0 ? (
										<p className="px-3 py-3.5 text-note text-muted-foreground">
											No one matches that search.
										</p>
									) : null}
								</div>
							</ScrollFade>
						</div>
					) : null}
				</ScrollFade>
			)}
			{/* neither row shrinks, so every pixel here is one the questions never get: on a short
			    sheet the day sits beside the press instead of above it */}
			<div className="flex shrink-0 flex-col px-4 pt-3.5 short:flex-row short:items-center short:gap-3 short:pt-2">
				<div className="flex flex-col short:min-w-0 short:flex-1">
					<Field data-invalid={atDate || undefined} orientation="horizontal">
						<FieldLabel htmlFor={dateId}>Day</FieldLabel>
						<Input
							aria-describedby={atDate ? refusalId : undefined}
							aria-invalid={atDate || undefined}
							className={cn("h-11 w-auto px-3", invalidControl)}
							id={dateId}
							max={today}
							min={openMonthStart(today)}
							onChange={(event) => {
								setDate(event.target.value);
								setProblem(null);
							}}
							ref={dateBox}
							type="date"
							value={date}
						/>
					</Field>
					{/* mounted and never hidden: a region that appears holding its text is read by nobody.
					    the short footer shrinks for nothing, so a refusal drawn here takes its two
					    note-role lines out of the scrolling questions: 44px holds that box on the step,
					    reserved whether or not the write has refused anything */}
					<div className="short:min-h-11" role="alert">
						{reason === null ? null : (
							<div className="pt-1.5">
								<FieldMessage id={refusalId}>{reason}</FieldMessage>
							</div>
						)}
					</div>
				</div>
				<Button
					aria-busy={saving}
					aria-describedby={reason !== null && !atDate ? refusalId : undefined}
					aria-disabled={held}
					className="mt-4.5 h-12 w-full rounded-lg aria-disabled:opacity-(--overlay-disabled) short:mt-0 short:w-auto"
					type="submit"
				>
					<span className="text-button-lg font-semibold">
						{saving ? "Saving…" : `Save ${activity.name}`}
					</span>
				</Button>
			</div>
		</form>
	);
}

/** an axis as the sheet asks it: the um writes the question in lower case */
const asQuestion = (axis: string) =>
	axis.charAt(0).toUpperCase() + axis.slice(1);

/** what the agent reads when the write turns the day down */
function refusalWording(problem: string): string {
	return problem in PROBLEM_WORDING
		? PROBLEM_WORDING[problem as LogProblem]
		: PROBLEM_WORDING.unavailable;
}
