import { ChevronRightIcon, PlusIcon, XIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type {
	CatalogueActivity,
	CatalogueCategory,
	CatalogueVariant,
} from "@/activity/catalogue.server";
import type {
	UnitEventGroup,
	UnitEventRemoveResult,
	UnitEventResult,
	UnitEventTick,
} from "@/activity/unit-event.server";
import { agentCount, shortDateLineLabel } from "@/components/agent/format";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { dangerGhost, dangerOutline } from "@/components/danger-press";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Sheet,
	SheetClose,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { openMonthStart } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import { AttendeeTicks } from "./attendee-ticks";

/** the row on one agent's day: the only handle a removal has, since the event carries no id */
export interface UnitEventRow {
	agentCode: string;
	activityId: string;
}

/** one unit event as the sheet submits it: the room's own variants, and each attendee's own */
export interface UnitEventEntry {
	date: string;
	activityTypeId: string;
	variantIds: string[];
	attendees: { agentCode: string; variantIds: string[] }[];
}

/**
 * every reason the three writes this sheet makes can name, taken off the writes themselves — so a
 * key below that no write can answer with is a type error, and a reason renamed at the write is one
 * here too. `not_a_unit_activity` and `future_day` are unreachable on the removal path and reachable
 * on the log path, so both are worded rather than narrowed out
 */
type Refused = Extract<
	UnitEventResult | UnitEventRemoveResult,
	{ ok: false }
>["reason"];

const WORDING: Record<Refused, string> = {
	month_closed:
		"That month is closed. Log days in this month, and last month's up to the 5th.",
	future_day: "That day hasn't started. Pick today or a day before it.",
	agent_seat: "This seat can't log the unit's own activities.",
	not_a_unit_activity: "That one isn't the unit's to log. Pick another.",
	unknown_activity: "That is already off their day. Close this and look again.",
	already_superseded:
		"That is already off their day. Close this and look again.",
};

const SAVE_FAILED = "That didn't save. Try again.";

/** the press the sheet turns down itself, before there is anything to send */
const NO_ACTIVITY = "Pick the activity first.";
const UNANSWERED = "Answer every question before you save.";

/** which control a refusal is drawn at; `press` is the one no control on the sheet carries */
type RefusalAt = "date" | "press";

interface Refusal {
	at: RefusalAt;
	message: string;
}

/** the two the date control caused, and so the two it is marked for */
const DATE_REASONS: ReadonlySet<string> = new Set([
	"month_closed",
	"future_day",
]);

const wordingFor = (reason: string): string =>
	reason in WORDING ? WORDING[reason as Refused] : SAVE_FAILED;

const refusalOf = (reason: string): Refusal => ({
	at: DATE_REASONS.has(reason) ? "date" : "press",
	message: wordingFor(reason),
});

/**
 * the event as a whole, as a refusal names it. a space is load-bearing: `agentCodeInput` refuses
 * one, so no attendee's code can collide with this
 */
const THE_EVENT = "the event";

export interface UnitEventSheetProps {
	/** the event already logged, or null while this is the press that logs one */
	group: UnitEventGroup | null;
	/** what the catalogue says the unit records, in the um's category order */
	activities: CatalogueCategory[];
	/** the whole unit in force today, the um among them */
	attendees: HelperChoice[];
	/** the manila day the log form opens on, and the latest day it offers */
	today: string;
	onLog(entry: UnitEventEntry): Promise<UnitEventResult>;
	onUntick(row: UnitEventRow): Promise<UnitEventRemoveResult>;
	onRemoveEvent(rows: UnitEventRow[]): Promise<UnitEventRemoveResult>;
}

/**
 * *Log a unit activity* and its correction, on one surface: the trigger is the press while nothing
 * is recorded and the event's own row once something is, and the body branches the same way. a tick
 * coming off leaves the trigger standing, so focus comes back to it rather than to the body
 * (`client-step-sheet.tsx`); an event removed whole takes its own row with it, and there it cannot.
 */
export function UnitEventSheet({
	group,
	activities,
	attendees,
	today,
	onLog,
	onUntick,
	onRemoveEvent,
}: UnitEventSheetProps) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);

	return (
		<Sheet onOpenChange={setOpen} open={open}>
			<SheetTrigger asChild>
				{group === null ? (
					<Button className="h-11 shrink-0 px-4" type="button">
						<PlusIcon aria-hidden="true" className="size-4.5" />
						<span className="text-ui font-semibold">Log a unit activity</span>
					</Button>
				) : (
					<button className={GROUP_ROW} type="button">
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="text-row-title">
								<EventName group={group} />
							</span>
							<span className="text-caption font-regular text-muted-foreground">
								<Pause />
								{shortDateLineLabel(group.date)}
							</span>
						</span>
						<span className="shrink-0 text-caption text-muted-foreground">
							<Pause />
							{agentCount(group.ticks.length)}
						</span>
						<ChevronRightIcon
							aria-hidden="true"
							className="size-4 shrink-0 text-(--text-placeholder)"
						/>
					</button>
				)}
			</SheetTrigger>
			{/* capped and centred past a phone: uncapped, the tick list would sit a screen away from its own box */}
			<BottomSheetContent aria-describedby={undefined} compactWhenShort>
				{/* mounted only while open, so every opening starts from the page's own fresh read */}
				{group === null ? (
					<LogBody
						activities={activities}
						attendees={attendees}
						onDone={close}
						onLog={onLog}
						today={today}
					/>
				) : (
					<RecordedBody
						activities={activities}
						group={group}
						onDone={close}
						onRemoveEvent={onRemoveEvent}
						onUntick={onUntick}
					/>
				)}
			</BottomSheetContent>
		</Sheet>
	);
}

/**
 * the activity, then the room's own variants in a lighter ink. the comma is for a reader alone:
 * the eye has the colour change to split them
 */
function EventName({ group }: { group: UnitEventGroup }) {
	return (
		<>
			{group.activityName}
			{group.variantNames.length === 0 ? null : (
				<>
					<Pause />
					<span className="text-muted-foreground">
						{group.variantNames.join(", ")}
					</span>
				</>
			)}
		</>
	);
}

/**
 * a comma between two parts a reader would otherwise hear run together. it leads the part after
 * it, since the name computation trims a part's trailing space; the space sits outside it, where
 * the eye needs one between two names on a line and collapses one opening a line
 */
const Pause = () => (
	<>
		<span className="sr-only">,</span>{" "}
	</>
);

/** one logged event as the section lists it, and the press that opens it again */
const GROUP_ROW = cn(
	"flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none",
	"not-last:shadow-(--divider-bottom) hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
);

function SheetHead({
	title,
	children,
}: {
	title: ReactNode;
	/** the facts under the title: a logged event's day, and what every attendee answered alike */
	children?: ReactNode;
}) {
	return (
		<div className="flex shrink-0 items-start justify-between gap-2 px-4 pb-3 short:pb-1.5">
			<div className="flex min-w-0 flex-col gap-0.5">
				<SheetTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="font-display text-h4">{title}</span>
				</SheetTitle>
				{children}
			</div>
			<SheetClose asChild>
				<Button
					className="-mr-2.5 size-11 shrink-0"
					size="icon-lg"
					type="button"
					variant="ghost"
				>
					<XIcon className="size-5" />
					<span className="sr-only">Close</span>
				</Button>
			</SheetClose>
		</div>
	);
}

/** the press held for want of an answer the sheet can see is missing, at the control that answers it */
type Missing = "activity" | "variant" | "ticks";

/**
 * one unit event, logged once for the room. the activity and its variant are the event's own and
 * are chosen at the top; a variant on a named axis is the attendee's own and is offered on that
 * attendee's row instead (ticket t10) — the split is the axis having a name, so a variant the um
 * composes later lands on the right side by itself.
 */
function LogBody({
	activities,
	attendees,
	today,
	onLog,
	onDone,
}: {
	activities: CatalogueCategory[];
	attendees: HelperChoice[];
	today: string;
	onLog: UnitEventSheetProps["onLog"];
	onDone: () => void;
}) {
	const idBase = useId();
	const activityId = `${idBase}-activity`;
	const activityLabelId = `${activityId}-label`;
	const whichId = `${idBase}-which`;
	const dateId = `${idBase}-date`;
	const missingId = `${idBase}-missing`;
	const refusalId = `${idBase}-refusal`;
	const activityBox = useRef<HTMLButtonElement>(null);
	const firstVariant = useRef<HTMLButtonElement>(null);
	const dateBox = useRef<HTMLInputElement>(null);
	const firstRow = useRef<HTMLInputElement>(null);
	const [picked, setPicked] = useState("");
	const [date, setDate] = useState(today);
	const [variantId, setVariantId] = useState("");
	const [ticked, setTicked] = useState<ReadonlyMap<string, readonly string[]>>(
		new Map(),
	);
	const [missing, setMissing] = useState<Missing | null>(null);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const [saving, setSaving] = useState(false);

	const activity = activityById(activities, picked);
	// a variant on an unnamed axis answers the activity's own one question, whatever the catalogue
	// splits it across; every one on a named axis belongs to the attendee the um ticks it for
	const roomVariants = variantsOn(activity, "unnamed");
	const ownVariants = variantsOn(activity, "named");
	const unanswered = roomVariants.length > 0 && variantId === "";
	const held = saving || activity === null || unanswered || ticked.size === 0;
	const atDate = refusal?.at === "date";

	const pickActivity = (next: string) => {
		setPicked(next);
		// a variant belongs to the activity that offered it; who was in the room does not
		setVariantId("");
		setTicked((was) => new Map([...was.keys()].map((code) => [code, []])));
		setMissing(null);
		setRefusal(null);
	};

	const tick = (agentCode: string, on: boolean) => {
		setMissing(null);
		setTicked((was) => {
			const next = new Map(was);
			// unticking a presence clears that attendee's own ticks with it: a tick about someone who
			// was not there is not a state to hold
			if (on) next.set(agentCode, []);
			else next.delete(agentCode);
			return next;
		});
	};

	const tickOwn = (agentCode: string, variant: string, on: boolean) => {
		setTicked((was) => {
			const had = was.get(agentCode);
			if (had === undefined) return was;
			const next = new Map(was);
			next.set(
				agentCode,
				on ? [...had, variant] : had.filter((id) => id !== variant),
			);
			return next;
		});
	};

	const everyone = (on: boolean) => {
		setMissing(null);
		// whatever the search box holds: a select-all that silently does less than it says is worse
		// than none
		setTicked(
			on ? new Map(attendees.map((who) => [who.agentCode, []])) : new Map(),
		);
	};

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving) return;
		if (activity === null) {
			setMissing("activity");
			activityBox.current?.focus();
			return;
		}
		if (unanswered) {
			setMissing("variant");
			firstVariant.current?.focus();
			return;
		}
		if (ticked.size === 0) {
			setMissing("ticks");
			firstRow.current?.focus();
			return;
		}
		setSaving(true);
		setMissing(null);
		setRefusal(null);
		try {
			const answer = await onLog({
				date,
				activityTypeId: activity.id,
				variantIds: variantId === "" ? [] : [variantId],
				attendees: [...ticked].map(([agentCode, variantIds]) => ({
					agentCode,
					variantIds: [...variantIds],
				})),
			});
			if (answer.ok) {
				// the new event lands in the list behind the sheet, so the save reports in a toast
				toast.success(
					`${activity.name} logged for ${agentCount(ticked.size)}.`,
				);
				return onDone();
			}
			const refused = refusalOf(answer.reason);
			setRefusal(refused);
			if (refused.at === "date") dateBox.current?.focus();
		} catch {
			// a request that threw is a save that did not land, and no control caused it
			setRefusal({ at: "press", message: SAVE_FAILED });
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={save}>
			<SheetHead title="Log a unit activity" />
			<ScrollFade className="flex min-h-0 flex-1 flex-col gap-4.5 px-4">
				{/* stacked on a phone: a date box and a picker share 375px badly */}
				<div className="grid shrink-0 gap-4.5 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<span className="text-label" id={activityLabelId}>
							Activity
						</span>
						<Select onValueChange={pickActivity} value={picked}>
							{/* the trail names the question and then the answer: aria-labelledby replaces
							    the trigger's own content, so it has to point back at itself to keep it */}
							<SelectTrigger
								aria-describedby={
									missing === "activity" ? missingId : undefined
								}
								aria-invalid={missing === "activity" || undefined}
								aria-labelledby={`${activityLabelId} ${activityId}`}
								className="w-full px-3 data-[size=default]:h-11"
								id={activityId}
								ref={activityBox}
							>
								<SelectValue placeholder="Pick one" />
							</SelectTrigger>
							<SelectContent>
								{activities.map((category) => (
									<SelectGroup key={category.id}>
										<SelectLabel>{category.name}</SelectLabel>
										{category.activities.map((one) => (
											<SelectItem key={one.id} value={one.id}>
												{one.name}
											</SelectItem>
										))}
									</SelectGroup>
								))}
							</SelectContent>
						</Select>
					</div>
					<Field className="gap-1.5" data-invalid={atDate || undefined}>
						<FieldLabel htmlFor={dateId}>Date</FieldLabel>
						<Input
							aria-describedby={atDate ? refusalId : undefined}
							aria-invalid={atDate || undefined}
							className={cn("h-11 w-full px-3", invalidControl)}
							id={dateId}
							max={today}
							min={openMonthStart(today)}
							onChange={(event) => {
								setDate(event.target.value);
								setRefusal(null);
							}}
							ref={dateBox}
							type="date"
							value={date}
						/>
					</Field>
				</div>
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div className="shrink-0 empty:hidden" role="alert">
					{refusal?.at === "date" ? (
						<FieldMessage id={refusalId}>{refusal.message}</FieldMessage>
					) : null}
					{missing === "activity" ? (
						<FieldMessage id={missingId}>{NO_ACTIVITY}</FieldMessage>
					) : null}
				</div>
				{roomVariants.length === 0 ? null : (
					<div className="flex shrink-0 flex-col gap-2">
						<span className="text-label" id={whichId}>
							Which one
						</span>
						{/* block flow, so the region below costs no room and no gap while empty */}
						<div>
							<ToggleGroup.Root
								aria-describedby={missing === "variant" ? missingId : undefined}
								aria-labelledby={whichId}
								className="flex flex-wrap gap-1.5"
								onValueChange={(next) => {
									// radix clears a single group when its checked item is pressed again;
									// the activity keeps its answer
									if (next === "") return;
									setMissing(null);
									setVariantId(next);
								}}
								type="single"
								value={variantId}
							>
								{roomVariants.map((variant, at) => (
									<ToggleGroup.Item
										className={choicePill}
										key={variant.id}
										ref={at === 0 ? firstVariant : undefined}
										value={variant.id}
									>
										{variant.name}
									</ToggleGroup.Item>
								))}
							</ToggleGroup.Root>
							<div role="alert">
								{missing === "variant" ? (
									<div className="pt-1.5">
										<FieldMessage id={missingId}>{UNANSWERED}</FieldMessage>
									</div>
								) : null}
							</div>
						</div>
					</div>
				)}
				<AttendeeTicks
					attendees={attendees}
					firstRow={firstRow}
					heldId={missing === "ticks" ? missingId : undefined}
					onEveryone={everyone}
					onOwnVariant={tickOwn}
					onTick={tick}
					ownVariants={ownVariants}
					ticked={ticked}
				/>
			</ScrollFade>
			<div className="flex shrink-0 flex-col gap-1.5 border-border border-t px-4 pt-3">
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div className="empty:hidden" role="alert">
					{refusal?.at === "press" ? (
						<FieldMessage id={refusalId}>{refusal.message}</FieldMessage>
					) : null}
				</div>
				<Button
					aria-busy={saving}
					aria-describedby={
						missing !== null
							? missingId
							: refusal?.at === "press"
								? refusalId
								: undefined
					}
					aria-disabled={held}
					className="h-12 w-full rounded-lg aria-disabled:opacity-(--overlay-disabled)"
					type="submit"
				>
					<span className="text-button-lg font-semibold">
						{saving
							? "Saving…"
							: activity === null
								? "Save"
								: `Save ${activity.name}`}
					</span>
				</Button>
			</div>
		</form>
	);
}

/**
 * one logged event: who it landed on, with a tick each and the whole event beneath them. the two
 * presses are different statements — unticking says who was in the room, removing says it did not
 * happen — and the write words their refusals separately, so each reports at its own control.
 */
function RecordedBody({
	group,
	activities,
	onUntick,
	onRemoveEvent,
	onDone,
}: {
	group: UnitEventGroup;
	activities: CatalogueCategory[];
	onUntick: UnitEventSheetProps["onUntick"];
	onRemoveEvent: UnitEventSheetProps["onRemoveEvent"];
	onDone: () => void;
}) {
	const idBase = useId();
	const eventRefusalId = `${idBase}-event`;
	// an agent code, or `THE_EVENT` for the press that takes the whole thing off
	const [running, setRunning] = useState<string | null>(null);
	const [refusal, setRefusal] = useState<{
		at: string;
		message: string;
	} | null>(null);
	const names = variantIndex(activities);
	const shared = sharedVariantIds(group.ticks);
	// the room's own variants are named in the title, so the line under it carries only what every
	// attendee happened to answer alike
	const sharedNames = namesOf(
		group.ticks.at(0)?.variantIds ?? [],
		names,
		(id) => shared.has(id) && !group.variantNames.includes(names.get(id) ?? ""),
	);

	const run = async (
		at: string,
		write: () => Promise<UnitEventRemoveResult>,
		/** a press that lands with nothing left to correct closes the sheet; a tick off leaves plenty */
		closes: boolean,
	) => {
		if (running !== null) return;
		setRunning(at);
		setRefusal(null);
		try {
			const answer = await write();
			// the group is the read's own presentation, so the fresh read is the whole report
			if (answer.ok) {
				if (closes) onDone();
				return;
			}
			setRefusal({ at, message: wordingFor(answer.reason) });
		} catch {
			setRefusal({ at, message: SAVE_FAILED });
		} finally {
			setRunning(null);
		}
	};

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<SheetHead title={<EventName group={group} />}>
				<span className="text-caption font-regular text-muted-foreground">
					{shortDateLineLabel(group.date)}
				</span>
				{sharedNames === "" ? null : (
					<span className="text-caption font-regular text-muted-foreground">
						{sharedNames}
					</span>
				)}
			</SheetHead>
			<span className="shrink-0 px-4 pb-2 text-label">Who was there</span>
			<ScrollFade className="min-h-0 flex-1">
				{group.ticks.map((tick) => {
					const rowId = `${idBase}-${tick.agentCode}`;
					const nameId = `${rowId}-name`;
					const pressId = `${rowId}-press`;
					const own = namesOf(tick.variantIds, names, (id) => !shared.has(id));
					const pressed = running === tick.agentCode;
					return (
						<div
							className="flex min-h-14 items-center gap-3 px-4 py-2 not-last:shadow-(--divider-bottom)"
							key={tick.activityId}
						>
							<span className="flex min-w-0 flex-1 flex-col">
								<span className="text-row-title" id={nameId}>
									{tick.name}
								</span>
								{own === "" ? null : (
									<span className="text-caption font-regular text-muted-foreground">
										{own}
									</span>
								)}
								{/* mounted and never hidden: a region that appears holding its text is
								    read by nobody */}
								<span className="empty:hidden" role="alert">
									{refusal?.at === tick.agentCode ? (
										<FieldMessage id={rowId}>{refusal.message}</FieldMessage>
									) : null}
								</span>
							</span>
							<Button
								aria-busy={pressed}
								aria-describedby={
									refusal?.at === tick.agentCode ? rowId : undefined
								}
								aria-disabled={running !== null}
								// the visible word is the same on every row, and the row it acts on is
								// drawn beside it: pointing at both nodes beats a second copy of either
								aria-labelledby={`${pressId} ${nameId}`}
								className={cn(
									"shrink-0 aria-disabled:opacity-(--overlay-disabled)",
									dangerOutline,
								)}
								onClick={() =>
									run(
										tick.agentCode,
										() =>
											onUntick({
												agentCode: tick.agentCode,
												activityId: tick.activityId,
											}),
										false,
									)
								}
								size="sm"
								type="button"
								variant="destructive"
							>
								<span id={pressId}>{pressed ? "Removing…" : "Remove"}</span>
							</Button>
						</div>
					);
				})}
			</ScrollFade>
			<div className="flex shrink-0 flex-col gap-1.5 border-border border-t px-4 pt-3">
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div className="empty:hidden" role="alert">
					{refusal?.at === THE_EVENT ? (
						<FieldMessage id={eventRefusalId}>{refusal.message}</FieldMessage>
					) : null}
				</div>
				<Button
					aria-busy={running === THE_EVENT}
					aria-describedby={
						refusal?.at === THE_EVENT ? eventRefusalId : undefined
					}
					aria-disabled={running !== null}
					className={cn(
						"h-11 self-center aria-disabled:opacity-(--overlay-disabled)",
						dangerGhost,
					)}
					onClick={() =>
						run(
							THE_EVENT,
							() =>
								onRemoveEvent(
									group.ticks.map((tick) => ({
										agentCode: tick.agentCode,
										activityId: tick.activityId,
									})),
								),
							true,
						)
					}
					type="button"
					variant="destructive"
				>
					<span className="text-ui font-medium underline underline-offset-2">
						{running === THE_EVENT ? "Removing…" : "Remove for everyone"}
					</span>
				</Button>
			</div>
		</div>
	);
}

/** the activity the picker names, or null while it names nothing the catalogue still holds */
function activityById(
	activities: CatalogueCategory[],
	id: string,
): CatalogueActivity | null {
	for (const category of activities) {
		for (const activity of category.activities) {
			if (activity.id === id) return activity;
		}
	}
	return null;
}

/** the room's own variants, or the attendee's: which side a variant falls on is its axis having a name */
function variantsOn(
	activity: CatalogueActivity | null,
	side: "unnamed" | "named",
): CatalogueVariant[] {
	return (activity?.axes ?? [])
		.filter((axis) => (axis.axis === null) === (side === "unnamed"))
		.flatMap((axis) => axis.variants);
}

/** what the catalogue calls each variant; an id it no longer holds has no name to print */
function variantIndex(activities: CatalogueCategory[]): Map<string, string> {
	const names = new Map<string, string>();
	for (const category of activities) {
		for (const activity of category.activities) {
			for (const axis of activity.axes) {
				for (const variant of axis.variants)
					names.set(variant.id, variant.name);
			}
		}
	}
	return names;
}

/**
 * the variants every tick in the group carries, which is what the room was logged for. the read
 * groups on the day and the type alone, so two genuinely different events of one type on one day
 * arrive as one group — and there the intersection is empty and each row names its own
 */
function sharedVariantIds(ticks: readonly UnitEventTick[]): Set<string> {
	const [first, ...rest] = ticks;
	if (first === undefined) return new Set();
	return new Set(
		first.variantIds.filter((id) =>
			rest.every((tick) => tick.variantIds.includes(id)),
		),
	);
}

const namesOf = (
	variantIds: readonly string[],
	names: Map<string, string>,
	keep: (id: string) => boolean,
): string =>
	variantIds
		.filter(keep)
		.map((id) => names.get(id))
		.filter((name): name is string => name !== undefined)
		.join(", ");
