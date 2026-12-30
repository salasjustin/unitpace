import { ChevronRightIcon, XIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import {
	type FormEvent,
	type ReactElement,
	type ReactNode,
	useId,
	useState,
} from "react";
import { toast } from "sonner";
import type {
	HistoryEvent,
	HistoryEventDay,
} from "@/activity/activity-history.server";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import { APPROACH_KINDS, type ApproachKind } from "@/activity/funnels";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { dangerOutline } from "@/components/danger-press";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage } from "@/components/form/field-message";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetClose,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import type { ApproachPurpose } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ChallengeLines, type ChallengeLinesProps } from "./challenge-lines";
import { eventDayLabel, fullDayLabel } from "./format";
import {
	type EventQuestions,
	eventQuestions,
	readEvent,
} from "./history-event";
import {
	type CorrectEventOutcome,
	correctionWording,
	PRESS_FAILED,
	type RemoveEventOutcome,
	removalWording,
} from "./history-refusals";

/** one of the agent's own events as History restates it; the seat's own code is the route's */
export interface EventCorrection {
	activityId: string;
	/** the day the event is on, which a correction never moves */
	date: string;
	what:
		| { activityTypeId: string; variantIds: string[] }
		| { funnelStep: "approached"; purpose?: ApproachPurpose };
	/** the tag the row already carries, passed back so restating the row does not drop it */
	helpedBy?: string;
}

export interface ActivityHistoryProps {
	/** every challenge running today the agent is in, soonest to end first */
	challenges: RunningChallenge[];
	/** the viewer's own code, so each challenge line reads their standing; null as `days` is */
	agentCode: string | null;
	challengeLink: ChallengeLinesProps["challengeLink"];
	/** the days loaded so far, newest first; null on a seat with no agent code */
	days: HistoryEventDay[] | null;
	/** the manila day, so the newest heading reads as the day it is */
	today: string;
	/** whether an earlier page exists; the route owns the cursor and the accumulating */
	hasEarlier: boolean;
	/** asks for the page under the last one loaded. a rejection is drawn at the press */
	onShowEarlier(): Promise<void>;
	/** the activities the agent logs themselves, which a correction is held to */
	loggable: CatalogueCategory[];
	/** restates one event. it resolves with the write's own answer rather than throwing */
	onCorrect(correction: EventCorrection): Promise<CorrectEventOutcome>;
	/** takes the newest of a line's activities off the day, the same way */
	onRemove(removal: { activityId: string }): Promise<RemoveEventOutcome>;
	/** a line on a client leads to them: the route's own link element. left out, no line links */
	clientLink?: ClientLink;
	className?: string;
}

type ClientLink = (
	clientId: string,
	props: { className: string; children: ReactNode },
) => ReactElement;

/** a link to the line's client, where it has one */
type LinkWhat = (props: {
	className: string;
	children: ReactNode;
}) => ReactElement;

const NOT_LOADED = "That didn't load. Try again.";

/** the press a question still holds back, as the log sheet words it */
const UNANSWERED = "Answer every question before you save.";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const EVENT_ROW = cn("flex w-full items-baseline gap-3 px-4 py-2.5 text-left");

/**
 * the same row as a press. the ring is inset: the list clips its own corners, so an outer one is
 * cut at the top and bottom of the card
 */
const EVENT_PRESS = cn(
	EVENT_ROW,
	"outline-none hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
);

/**
 * a linked line as a press: a link cannot sit in a button, so the press is stretched over the row
 * under the link, which paints above it by coming later in the dom. the ring goes on the overlay
 */
const EVENT_OVERLAY_ROW = cn(EVENT_ROW, "relative hover:bg-muted");
const EVENT_OVERLAY_PRESS = cn(
	"outline-none after:absolute after:inset-0 focus-visible:after:shadow-(--ring-focus-inset)",
);
const CLIENT_LINK = cn(
	"relative -my-1 self-start py-1 break-words text-subtle underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-(--focus-ring)",
);
/**
 * the alias alone, inside the phrase. inline, so its padding grows the press without moving the
 * line and needs no negative margin; relative still lifts it above the overlay press
 */
const CLIENT_LINK_INLINE = cn(
	"relative py-1 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-(--focus-ring)",
);

/**
 * one thing an event was logged with. a pill because the answers read back as the answers the
 * agent pressed, and because a set of facts laid out as a set needs no punctuation between them
 */
const EVENT_TAG = cn(
	"rounded-pill bg-secondary px-2 py-0.5 text-tab font-semibold text-(--text-subtle)",
);

/**
 * the agent's Activity: the challenges they are running in, then every event on their past days,
 * newest day first. no event carries points and no day a total — an event is the record, and the
 * counters are on Home.
 */
export function ActivityHistory({
	challenges,
	agentCode,
	challengeLink,
	days,
	today,
	hasEarlier,
	onShowEarlier,
	loggable,
	onCorrect,
	onRemove,
	clientLink,
	className,
}: ActivityHistoryProps) {
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			{/* the drawn screens carry no page title; the shell's own line heads them */}
			<h1 className="sr-only">Activity</h1>
			<ChallengeLines
				agentCode={agentCode}
				challengeLink={challengeLink}
				challenges={challenges}
			/>
			{days === null ? (
				<p className="text-note text-muted-foreground">
					There are no events to show on this seat.
				</p>
			) : days.length === 0 ? (
				<p className="text-note text-muted-foreground">No events yet.</p>
			) : (
				<>
					{days.map((day) => (
						<EventDay
							clientLink={clientLink}
							day={day}
							key={day.date}
							loggable={loggable}
							onCorrect={onCorrect}
							onRemove={onRemove}
							today={today}
						/>
					))}
					{hasEarlier ? <EarlierPress onShowEarlier={onShowEarlier} /> : null}
				</>
			)}
		</div>
	);
}

interface EventActions {
	loggable: CatalogueCategory[];
	onCorrect(correction: EventCorrection): Promise<CorrectEventOutcome>;
	onRemove(removal: { activityId: string }): Promise<RemoveEventOutcome>;
	clientLink?: ClientLink;
}

/** one day of events, in the order the read gives them */
function EventDay({
	day,
	today,
	...actions
}: EventActions & { day: HistoryEventDay; today: string }) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-2">
			<h2
				className="px-0.5 text-note font-semibold text-(--text-subtle)"
				id={headingId}
			>
				{eventDayLabel(day.date, today)}
			</h2>
			<ul className="overflow-hidden rounded-md bg-card">
				{day.events.map((event) => (
					<li
						className="not-last:shadow-(--divider-bottom)"
						key={event.activityIds[0]}
					>
						<EventLine date={day.date} event={event} {...actions} />
					</li>
				))}
			</ul>
		</section>
	);
}

/**
 * one line, with the press its own flags permit and nothing else. the flags are the record's
 * answer, so no rule here is derived a second time from who caused the event
 */
function EventLine({
	event,
	date,
	loggable,
	onCorrect,
	onRemove,
	clientLink,
}: EventActions & { event: HistoryEvent; date: string }) {
	const activityId = event.activityIds[0];
	const questions = eventQuestions(event, loggable);
	const offers =
		activityId !== undefined && (questions !== null || event.removable);
	const clientId = event.what.clientId ?? null;
	const linkWhat: LinkWhat | undefined =
		clientLink === undefined || clientId === null
			? undefined
			: (props) => clientLink(clientId, props);
	if (!offers) {
		return (
			<div className={EVENT_ROW}>
				<EventBody event={event} linkWhat={linkWhat} />
			</div>
		);
	}
	return (
		<EventSheet
			activityId={activityId}
			date={date}
			event={event}
			linkWhat={linkWhat}
			onCorrect={onCorrect}
			onRemove={onRemove}
			questions={questions}
		/>
	);
}

/**
 * what one line says, as parts: when and how many, then what happened and what it was logged
 * with. nothing on the row joins two facts with a separator
 */
function EventBody({
	event,
	linkWhat,
}: {
	event: HistoryEvent;
	linkWhat?: LinkWhat;
}) {
	const { what, person, tags, repeat } = readEvent(event);
	return (
		<>
			<span className="flex shrink-0 flex-col gap-0.5">
				<span className="text-caption text-muted-foreground tabular-nums">
					{event.time}
				</span>
				{repeat === null ? null : <RepeatCount count={repeat} />}
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				{/* the alias is the agent's own word for someone: a long one wraps rather than
				    widening the row past the phone */}
				{linkWhat === undefined ? (
					<span className="break-words text-subtle">{what}</span>
				) : person === undefined ? (
					linkWhat({ className: CLIENT_LINK, children: what })
				) : (
					<span className="break-words text-subtle">
						{`${person.lead} `}
						{linkWhat({
							className: CLIENT_LINK_INLINE,
							children: person.alias,
						})}
					</span>
				)}
				{tags.length === 0 ? null : <EventTags tags={tags} />}
			</span>
		</>
	);
}

/**
 * how many times the day repeated one event. a quantity rather than another thing that happened,
 * so it sits with the clock and not in the phrase
 */
function RepeatCount({ count }: { count: number }) {
	return (
		<span className="text-caption font-semibold text-(--text-subtle) tabular-nums">
			<span aria-hidden="true">{`\u00d7${count}`}</span>
			<span className="sr-only">{`${count} times`}</span>
		</span>
	);
}

/** what the event was logged with and who helped, one element each */
function EventTags({ tags }: { tags: readonly string[] }) {
	return (
		<span className="flex flex-wrap gap-1">
			{tags.map((tag, at) => (
				<span className={EVENT_TAG} key={`${at}-${tag}`}>
					{tag}
				</span>
			))}
		</span>
	);
}

interface EventSheetProps extends Omit<
	EventActions,
	"loggable" | "clientLink"
> {
	event: HistoryEvent;
	date: string;
	/** the newest of the line's activities: the one a correction restates and a removal takes off */
	activityId: string;
	questions: EventQuestions | null;
}

const CHEVRON = (
	<ChevronRightIcon
		aria-hidden="true"
		className="size-4 shrink-0 self-center text-(--text-placeholder)"
	/>
);

/** the line as its own press, and what it offers behind it */
function EventSheet({
	linkWhat,
	...panel
}: EventSheetProps & { linkWhat?: LinkWhat }) {
	const [open, setOpen] = useState(false);
	// the title names the event and this names the rest of it: what it was logged with, and when
	const aboutId = useId();
	const { event } = panel;
	const { what, tags, repeat } = readEvent(event);
	return (
		<Sheet onOpenChange={setOpen} open={open}>
			{linkWhat ? (
				<div className={EVENT_OVERLAY_ROW}>
					<SheetTrigger asChild>
						{/* the row it covers is not its content, so it is named as the plain press reads */}
						<button
							aria-label={[
								event.time,
								...(repeat === null ? [] : [`${repeat} times`]),
								what,
								...tags,
							].join(" ")}
							className={EVENT_OVERLAY_PRESS}
							type="button"
						/>
					</SheetTrigger>
					<EventBody event={event} linkWhat={linkWhat} />
					{CHEVRON}
				</div>
			) : (
				<SheetTrigger asChild>
					<button className={EVENT_PRESS} type="button">
						<EventBody event={event} />
						{CHEVRON}
					</button>
				</SheetTrigger>
			)}
			<BottomSheetContent aria-describedby={aboutId} compactWhenShort>
				{/* mounted only while open, so every opening starts from the line as it now stands */}
				<EventPanel
					{...panel}
					aboutId={aboutId}
					onDone={() => setOpen(false)}
				/>
			</BottomSheetContent>
		</Sheet>
	);
}

/** what the agent may do to one of their own events: restate it, or take one off */
function EventPanel({
	event,
	date,
	activityId,
	questions,
	aboutId,
	onCorrect,
	onRemove,
	onDone,
}: Omit<EventSheetProps, "children"> & {
	aboutId: string;
	onDone: () => void;
}) {
	const { what, tags, repeat } = readEvent(event);
	return (
		<>
			<div className="flex shrink-0 items-start justify-between gap-2 px-4">
				<SheetTitle className="min-w-0">
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="break-words font-display text-h4">{what}</span>
				</SheetTitle>
				<SheetClose asChild>
					<Button className="-mr-2.5 size-11" size="icon-lg" variant="ghost">
						<XIcon className="size-5" />
						<span className="sr-only">Close</span>
					</Button>
				</SheetClose>
			</div>
			<div className="flex shrink-0 flex-col gap-1.5 px-4 pb-2" id={aboutId}>
				{tags.length === 0 ? null : <EventTags tags={tags} />}
				<span className="flex flex-wrap items-baseline gap-2 text-caption text-muted-foreground">
					{repeat === null ? null : <RepeatCount count={repeat} />}
					<span>{`${event.time}, ${fullDayLabel(date)}`}</span>
				</span>
			</div>
			<ScrollFade className="flex min-h-0 flex-1 flex-col gap-6 px-4 pt-2">
				{questions === null ? null : (
					<CorrectionForm
						activityId={activityId}
						date={date}
						helpedBy={event.helper?.agentCode}
						onCorrect={onCorrect}
						onDone={onDone}
						questions={questions}
					/>
				)}
				{event.removable ? (
					<RemovalPress
						activityId={activityId}
						folded={event.activityIds.length > 1}
						onDone={onDone}
						onRemove={onRemove}
					/>
				) : null}
			</ScrollFade>
		</>
	);
}

/** what the four approach presses are called, in the order Home offers them */
const PURPOSE_CHOICE: Record<ApproachKind, string> = {
	plain: "Plain",
	sell: "Sell",
	hire: "Hire",
	invite: "Invite",
};

/**
 * the event restated. an activity asks its own questions again rather than opening on the answers
 * it holds — the read names its variants and never identifies them, so there is nothing to
 * pre-select from; an approach's tag arrives as a value and does open on it
 */
function CorrectionForm({
	questions,
	activityId,
	date,
	helpedBy,
	onCorrect,
	onDone,
}: {
	questions: EventQuestions;
	activityId: string;
	date: string;
	helpedBy: string | undefined;
	onCorrect(correction: EventCorrection): Promise<CorrectEventOutcome>;
	onDone: () => void;
}) {
	const idBase = useId();
	const refusalId = `${idBase}-refusal`;
	const [chosen, setChosen] = useState<string[]>(() =>
		questions.kind === "approach"
			? [questions.purpose ?? "plain"]
			: questions.activity.axes.map(() => ""),
	);
	const [missing, setMissing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);

	// the question a held press is waiting on, or -1 once every one has an answer
	const unanswered = chosen.indexOf("");
	const held = saving || unanswered !== -1;

	const answer = (index: number, value: string) => {
		// radix clears a single group when its checked item is pressed again; a question keeps its answer
		if (value === "") return;
		setMissing(false);
		setRefusal(null);
		setChosen((was) => was.map((had, at) => (at === index ? value : had)));
	};

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving) return;
		if (unanswered !== -1) return setMissing(true);
		setSaving(true);
		setRefusal(null);
		try {
			const outcome = await onCorrect({
				activityId,
				date,
				what: whatOf(questions, chosen),
				helpedBy,
			});
			// the line is replaced by the re-read, so there is nothing left to confirm here
			if (outcome.ok) return onDone();
			setRefusal(correctionWording(outcome.reason));
		} catch {
			setRefusal(PRESS_FAILED);
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="flex shrink-0 flex-col gap-4.5" noValidate onSubmit={save}>
			{questions.kind === "approach" ? (
				<Questions
					answer={(value) => answer(0, value)}
					chosen={chosen[0] ?? ""}
					choices={APPROACH_KINDS.map((kind) => ({
						id: kind,
						name: PURPOSE_CHOICE[kind],
					}))}
					id={`${idBase}-purpose`}
					question="What it was for"
					unanswered={false}
				/>
			) : (
				questions.activity.axes.map((axis, index) => (
					<Questions
						answer={(value) => answer(index, value)}
						choices={axis.variants}
						chosen={chosen[index] ?? ""}
						id={`${idBase}-axis-${index}`}
						key={axis.axis ?? `${index}`}
						question={asQuestion(axis.axis, questions.activity.name)}
						unanswered={missing && index === unanswered}
					/>
				))
			)}
			<div>
				<Button
					aria-busy={saving}
					aria-describedby={refusal === null ? undefined : refusalId}
					aria-disabled={held}
					className="h-12 w-full rounded-lg aria-disabled:opacity-(--overlay-disabled)"
					type="submit"
				>
					<span className="text-button-lg font-semibold">
						{saving ? "Saving…" : "Save the correction"}
					</span>
				</Button>
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div className="not-empty:pt-2" role="alert">
					{refusal === null ? null : (
						<FieldMessage id={refusalId}>{refusal}</FieldMessage>
					)}
				</div>
			</div>
		</form>
	);
}

/** one question of a correction: its answers as pills, one of which is chosen */
function Questions({
	question,
	choices,
	chosen,
	answer,
	unanswered,
	id,
}: {
	question: string;
	choices: readonly { id: string; name: string }[];
	chosen: string;
	answer: (value: string) => void;
	unanswered: boolean;
	id: string;
}) {
	const heldId = `${id}-held`;
	return (
		<div className="flex flex-col gap-2">
			<span className="text-label" id={id}>
				{question}
			</span>
			{/* block flow, so the region below costs no room and no gap while empty */}
			<div>
				<ToggleGroup.Root
					aria-describedby={unanswered ? heldId : undefined}
					aria-labelledby={id}
					className="flex flex-wrap gap-1.5"
					onValueChange={answer}
					type="single"
					value={chosen}
				>
					{choices.map((choice) => (
						<ToggleGroup.Item
							className={choicePill}
							key={choice.id}
							value={choice.id}
						>
							{choice.name}
						</ToggleGroup.Item>
					))}
				</ToggleGroup.Root>
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div role="alert">
					{unanswered ? (
						<div className="pt-1.5">
							<FieldMessage id={heldId}>{UNANSWERED}</FieldMessage>
						</div>
					) : null}
				</div>
			</div>
		</div>
	);
}

/** the correction as the write takes it: the activity with its answers, or the approach's tag */
function whatOf(
	questions: EventQuestions,
	chosen: readonly string[],
): EventCorrection["what"] {
	if (questions.kind === "activity") {
		return {
			activityTypeId: questions.activity.id,
			variantIds: [...chosen],
		};
	}
	const kind = chosen[0];
	// the plain approach carries no tag at all, and the absence is what says so
	return {
		funnelStep: "approached",
		purpose:
			kind === undefined || kind === "plain"
				? undefined
				: (kind as ApproachPurpose),
	};
}

/**
 * taking one of a line's activities off the day. the line is gone with the press, so the answer
 * lands in a toast rather than at a control the re-read has taken away
 */
function RemovalPress({
	activityId,
	folded,
	onRemove,
	onDone,
}: {
	activityId: string;
	/** whether the line stands for more than one activity, which is what *one* means */
	folded: boolean;
	onRemove(removal: { activityId: string }): Promise<RemoveEventOutcome>;
	onDone: () => void;
}) {
	const [pressing, setPressing] = useState(false);

	const remove = async () => {
		if (pressing) return;
		setPressing(true);
		try {
			const outcome = await onRemove({ activityId });
			if (outcome.ok) {
				toast.success(folded ? "One taken off." : "Taken off.");
			} else {
				toast.error(removalWording(outcome.reason));
			}
		} catch {
			toast.error(PRESS_FAILED);
		} finally {
			setPressing(false);
			onDone();
		}
	};

	return (
		<Button
			aria-busy={pressing}
			aria-disabled={pressing}
			className={cn("h-11 shrink-0 self-start px-4.5", dangerOutline)}
			onClick={remove}
			type="button"
			variant="destructive"
		>
			{folded ? "Take one off" : "Take it off"}
		</Button>
	);
}

/** the page under the last one loaded, asked for and drawn where it was asked for */
function EarlierPress({ onShowEarlier }: { onShowEarlier(): Promise<void> }) {
	const failureId = useId();
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);

	const showEarlier = async () => {
		if (loading) return;
		setLoading(true);
		setFailed(false);
		try {
			await onShowEarlier();
		} catch {
			setFailed(true);
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="flex flex-col">
			<div aria-live="polite" className="not-empty:pb-2" role="status">
				{failed ? (
					<FieldMessage id={failureId}>{NOT_LOADED}</FieldMessage>
				) : null}
			</div>
			<Button
				aria-busy={loading}
				aria-describedby={failed ? failureId : undefined}
				aria-disabled={loading}
				className="h-10 self-start border-input px-4.5"
				onClick={showEarlier}
				type="button"
				variant="outline"
			>
				{loading ? "Loading…" : "Show earlier days"}
			</Button>
		</div>
	);
}

/** an axis as the sheet asks it; an activity asking one unnamed question asks about itself */
const asQuestion = (axis: string | null, activityName: string) =>
	axis === null ? activityName : axis.charAt(0).toUpperCase() + axis.slice(1);
