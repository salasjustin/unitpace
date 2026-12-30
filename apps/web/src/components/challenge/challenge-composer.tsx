import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	PencilIcon,
	PlusIcon,
	SlidersHorizontalIcon,
	XIcon,
} from "lucide-react";
import {
	type ReactElement,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useController, useForm } from "react-hook-form";
import * as z from "zod";
import type {
	CatalogueActivity,
	CatalogueCategory,
	Occupation,
} from "@/activity/catalogue.server";
import {
	createChallengeInput,
	setChallengeFirstDaysInput,
} from "@/challenge/challenge-inputs";
import type {
	AddChallengeRowResult,
	AddOnTheSpotRow,
	AddOnTheSpotRowResult,
	ChallengeDetail,
	ChallengeGoal,
	ChallengeGroupDetail,
	ChallengeRowDetail,
	ChallengeWriteResult,
	CreateChallengeGroupResult,
	DeleteChallengeGroupResult,
	DeleteChallengeRowResult,
	EditChallengeRow,
	EditChallengeRowResult,
	RenameChallengeGroupResult,
	ReorderChallengeGroupsResult,
	RescheduleChallengeResult,
	RowBase,
	RowDials,
	SetChallengeMembersResult,
	SetChallengeRowGroupResult,
} from "@/challenge/compose-challenge.server";
import type { RowClient } from "@/challenge/row-clients.server";
import type { RowRule } from "@/challenge/score-challenge.server";
import { agentCount } from "@/components/agent/format";
import { dangerGhost } from "@/components/danger-press";
import {
	DateRangeField,
	rangeControl,
} from "@/components/form/date-range-field";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	SaveButton,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import {
	ReorderHandle,
	reorder,
	reorderAccessibility,
	SortableItem,
	useReorderSensors,
} from "@/components/reorder/sortable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { AttendeeTicks } from "@/components/um/attendee-ticks";
import { ConfirmDialog } from "@/components/um/confirm-dialog";
import { CrumbTrail } from "@/components/um/crumb-trail";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import { AddRowDialog, NO_GROUP } from "./add-row-dialog";
import {
	challengeRefusal,
	refusalLine,
	SAVE_FAILED,
} from "./challenge-refusals";
import { phaseOf } from "./format";
import { GoalCard } from "./goal-card";
import { GroupNameDialog } from "./group-name-dialog";
import { RowDetailsDialog } from "./row-details-dialog";
import {
	type Dials,
	type DialsText,
	dialsForm,
	dialsText,
	firstDaysChip,
	rowBaseName,
} from "./rows";

/**
 * the window from coded as its line holds it: null is unticked, no limit; a ticked box left empty
 * reads as 0, so the endpoint's own rule refuses it rather than saving no limit
 */
const firstDaysText = z
	.string()
	.trim()
	.nullable()
	.transform((text) => (text === null ? null : Number(text)))
	.pipe(setChallengeFirstDaysInput.shape.days);

const windowText = (days: number | null) =>
	days === null ? null : String(days);

/** what ticking the window fills in */
const WINDOW_DAYS = "30";

const basicsForm = z.intersection(
	createChallengeInput,
	z.object({ firstDays: firstDaysText }),
);

type BasicsText = z.input<typeof basicsForm>;
type Basics = z.output<typeof basicsForm>;

/** every write the composer makes; each resolves to the write's own answer, and re-reads on ok */
export interface ChallengeComposerActions {
	onRetitle: (title: string) => Promise<ChallengeWriteResult>;
	onMoveWindow: (dates: {
		startDate: string;
		endDate: string;
	}) => Promise<RescheduleChallengeResult>;
	/** the whole set: a code left out stops being scored */
	onSetMembers: (agentCodes: string[]) => Promise<SetChallengeMembersResult>;
	/** a rule of every default narrows nothing, and reads back the same as none; so does a null client */
	onAddRow: (
		row: RowDials & {
			base: RowBase;
			rule: RowRule;
			client: RowClient | null;
		},
	) => Promise<AddChallengeRowResult>;
	/** the dials with the row's variants and rule, all of them, as the edit replaces each */
	onEditRow: (
		rowId: string,
		row: Omit<EditChallengeRow, "actor" | "rowId">,
	) => Promise<EditChallengeRowResult>;
	onRemoveRow: (rowId: string) => Promise<DeleteChallengeRowResult>;
	/** null clears it */
	onSetGoal: (goal: ChallengeGoal | null) => Promise<ChallengeWriteResult>;
	/** null clears it */
	onSetPrize: (prize: string | null) => Promise<ChallengeWriteResult>;
	/** every row counts only a member's first this many days from coded; null clears it */
	onSetFirstDays: (days: number | null) => Promise<ChallengeWriteResult>;
	onAddGroup: (name: string) => Promise<CreateChallengeGroupResult>;
	onRenameGroup: (
		groupId: string,
		name: string,
	) => Promise<RenameChallengeGroupResult>;
	/** every group the challenge holds, each once, in the new order */
	onOrderGroups: (groupIds: string[]) => Promise<ReorderChallengeGroupsResult>;
	onRemoveGroup: (groupId: string) => Promise<DeleteChallengeGroupResult>;
	/** null takes the row out of any group */
	onMoveRow: (
		rowId: string,
		groupId: string | null,
	) => Promise<SetChallengeRowGroupResult>;
	/** a row on an activity made in the same step, which lands in the unit's catalogue */
	onAddRowOnTheSpot: (
		row: RowDials & {
			activity: AddOnTheSpotRow["activity"];
			rule: Omit<RowRule, "minApi">;
		},
	) => Promise<AddOnTheSpotRowResult>;
}

export interface ChallengeComposerProps extends ChallengeComposerActions {
	/** the challenge as stored; its standings are the page's and not read here */
	challenge: Omit<ChallengeDetail, "score">;
	/** what a row may pay for, beside the five funnel steps */
	catalogue: CatalogueCategory[];
	/** the unit's occupation list, which a client-step row can narrow its clients to */
	occupations: Occupation[];
	/** every agent the members list offers, in the order it draws them */
	candidates: HelperChoice[];
	/** manila yyyy-mm-dd: once the start is on or before it, the start is fixed and a dial edit rescores the days so far */
	today: string;
	/** the crumb back: the route's own link to the challenge, carrying its label */
	backLink: ReactElement;
	/** the way out once composing is done: the route's own link to the challenge */
	doneLink: ReactElement;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const card = cn("rounded-md bg-card frame");
const box = cn("h-10 px-3", invalidControl);
const detailChip = cn("rounded-pill bg-muted px-2 text-note");
// the row table from 768 up: base, four dials, remove. on a phone each row stacks, its dials two up
const rowGrid = cn(
	"grid grid-cols-2 gap-x-2.5 gap-y-2 px-5 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto] md:items-center",
);
// a grouped challenge adds the group a row sits under, beside its base
const groupedRowGrid = cn(
	rowGrid,
	"md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_repeat(4,minmax(0,1fr))_auto]",
);

/**
 * a challenge as it is composed (the *Compose* board): its title and dates, who is in it, the rows
 * it pays for under its own groups, and its goal and prize. every change writes as it is made, so
 * there is no draft to lose
 */
export function ChallengeComposer({
	challenge,
	catalogue,
	occupations,
	candidates,
	today,
	backLink,
	doneLink,
	className,
	...actions
}: ChallengeComposerProps) {
	const begun = phaseOf(challenge, today) !== "upcoming";
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<CrumbTrail back={backLink} current="Edit" />

			<BasicsCard
				challenge={challenge}
				startLocked={begun}
				onMoveWindow={actions.onMoveWindow}
				onRetitle={actions.onRetitle}
				onSetFirstDays={actions.onSetFirstDays}
			>
				<MembersField
					candidates={candidates}
					members={challenge.members}
					onSetMembers={actions.onSetMembers}
				/>
			</BasicsCard>

			<RowsCard
				actions={actions}
				catalogue={catalogue}
				firstDaysFromCoded={challenge.firstDaysFromCoded}
				groups={challenge.groups}
				occupations={occupations}
				rescores={begun}
				rows={challenge.rows}
			/>

			<GoalCard
				challenge={challenge}
				onSetGoal={actions.onSetGoal}
				onSetPrize={actions.onSetPrize}
			/>

			<div className="flex justify-end">{doneLink}</div>
		</div>
	);
}

/** a reschedule refused over one of its dates, as the date to draw it on and its words; null for any other answer */
function dateRefusal(
	moved: RescheduleChallengeResult | null,
): { field: "startDate" | "endDate"; message: string } | null {
	if (moved === null || moved.ok) return null;
	const field =
		moved.reason === "start_locked"
			? "startDate"
			: moved.reason === "end_in_past"
				? "endDate"
				: null;
	return field === null ? null : { field, message: challengeRefusal(moved) };
}

function BasicsCard({
	challenge,
	startLocked,
	onRetitle,
	onMoveWindow,
	onSetFirstDays,
	children,
}: {
	challenge: ChallengeComposerProps["challenge"];
	/** the challenge has begun: its start is drawn fixed */
	startLocked: boolean;
	onRetitle: ChallengeComposerActions["onRetitle"];
	onMoveWindow: ChallengeComposerActions["onMoveWindow"];
	onSetFirstDays: ChallengeComposerActions["onSetFirstDays"];
	/** the members control, which saves on its own */
	children: ReactNode;
}) {
	const ids = useId();
	const saved = useSaveConfirmation();
	const {
		register,
		control,
		handleSubmit,
		reset,
		setError,
		clearErrors,
		formState,
	} = useForm<BasicsText, unknown, Basics>({
		resolver: zodResolver(basicsForm),
		defaultValues: {
			title: challenge.title,
			startDate: challenge.startDate,
			endDate: challenge.endDate,
			firstDays: windowText(challenge.firstDaysFromCoded),
		},
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (values) => {
		clearErrors("root");
		try {
			const retitled =
				values.title === challenge.title ? null : await onRetitle(values.title);
			const moved =
				values.startDate === challenge.startDate &&
				values.endDate === challenge.endDate
					? null
					: await onMoveWindow({
							startDate: values.startDate,
							endDate: values.endDate,
						});
			const narrowed =
				values.firstDays === challenge.firstDaysFromCoded
					? null
					: await onSetFirstDays(values.firstDays);
			const onDate = dateRefusal(moved);
			if (onDate)
				setError(
					onDate.field,
					{ message: onDate.message },
					{ shouldFocus: true },
				);
			const refusal =
				(retitled && refusalLine(retitled)) ??
				(moved && !onDate ? refusalLine(moved) : null) ??
				(narrowed && refusalLine(narrowed));
			if (refusal) {
				setError("root", { message: refusal });
				return;
			}
			if (onDate) return;
			reset({ ...values, firstDays: windowText(values.firstDays) });
			saved.confirm();
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	const edited = () => {
		saved.clear();
		if (errors.root) clearErrors("root");
	};
	// registered ahead of the dates, so a failed submit focuses the title first
	const title = register("title");
	const starts = useController({ control, name: "startDate" });
	const ends = useController({ control, name: "endDate" });
	const limit = useController({ control, name: "firstDays" });

	const titleId = `${ids}-title`;
	const titleError = errors.title?.message;
	const limitId = `${ids}-limit`;
	const daysId = `${ids}-first-days`;
	const daysError = errors.firstDays?.message;
	const limited = limit.field.value !== null;

	return (
		<section aria-label="Basics" className={cn(card, "p-5")}>
			<SaveForm
				className="flex flex-col gap-4"
				held={held}
				onEdit={edited}
				onSubmit={save}
			>
				<Field className="gap-1.5" data-invalid={titleError ? true : undefined}>
					<FieldLabel htmlFor={titleId}>Title</FieldLabel>
					<Input
						{...title}
						aria-describedby={titleError ? `${titleId}-error` : undefined}
						aria-invalid={titleError ? true : undefined}
						autoComplete="off"
						className={cn(box, "w-full")}
						id={titleId}
					/>
					{titleError ? (
						<FieldMessage id={`${titleId}-error`}>{titleError}</FieldMessage>
					) : null}
				</Field>
				<DateRangeField
					{...rangeControl(starts.field, ends.field, edited)}
					description={
						startLocked
							? "The challenge has started, so its start date stays as it is."
							: undefined
					}
					error={errors.startDate?.message ?? errors.endDate?.message}
					label="How long does this challenge run?"
					lockStart={startLocked}
					mode="popover"
				/>
				{children}
				<Field className="gap-1.5" data-invalid={daysError ? true : undefined}>
					<div className="flex flex-wrap items-center gap-2">
						<Checkbox
							// the sentence is the name, the typed days inside it included
							aria-labelledby={`${limitId}-lead ${daysId} ${limitId}-tail`}
							checked={limited}
							id={limitId}
							onCheckedChange={(checked) => {
								limit.field.onChange(checked === true ? WINDOW_DAYS : null);
								edited();
							}}
						/>
						<FieldLabel htmlFor={limitId} id={`${limitId}-lead`}>
							Only within
						</FieldLabel>
						<Input
							aria-describedby={daysError ? `${daysId}-error` : undefined}
							aria-invalid={daysError ? true : undefined}
							aria-label="Days after coded"
							autoComplete="off"
							className={cn(box, "w-16")}
							disabled={!limited}
							id={daysId}
							inputMode="numeric"
							name={limit.field.name}
							onBlur={limit.field.onBlur}
							onChange={(event) => limit.field.onChange(event.target.value)}
							ref={limit.field.ref}
							value={limit.field.value ?? ""}
						/>
						<FieldLabel htmlFor={limitId} id={`${limitId}-tail`}>
							days after each agent was coded
						</FieldLabel>
					</div>
					{daysError ? (
						<FieldMessage id={`${daysId}-error`}>{daysError}</FieldMessage>
					) : null}
				</Field>
				<div className="flex flex-col items-end gap-1.5">
					<SaveButton
						held={held}
						label="Save"
						refusalId={errors.root ? `${ids}-root` : undefined}
						saved={saved.showing}
						saving={isSubmitting}
					/>
					{errors.root?.message ? (
						<FieldMessage id={`${ids}-root`}>
							{errors.root.message}
						</FieldMessage>
					) : null}
				</div>
			</SaveForm>
		</section>
	);
}

/** who is in the challenge: the count is the control, and opens the list to tick */
function MembersField({
	members,
	candidates,
	onSetMembers,
}: {
	members: ChallengeDetail["members"];
	candidates: HelperChoice[];
	onSetMembers: ChallengeComposerActions["onSetMembers"];
}) {
	const [open, setOpen] = useState(false);
	useFocusReturn(open);
	const labelId = useId();
	const countId = useId();
	// a member the list no longer offers — a seat since closed — is still drawn, so it can be unticked
	const offered = [
		...candidates,
		...members
			.filter(
				(member) =>
					!candidates.some((one) => one.agentCode === member.agentCode),
			)
			.map((member) => ({
				agentCode: member.agentCode,
				name: member.name ?? member.agentCode,
			})),
	];
	return (
		<Field className="gap-1.5">
			<span className="text-label" id={labelId}>
				Members
			</span>
			<Button
				aria-labelledby={`${labelId} ${countId}`}
				className="h-10 w-full justify-start border-input px-3 font-regular"
				onClick={() => setOpen(true)}
				type="button"
				variant="outline"
			>
				{/* the role sits on a child: the vendored button sets its own size */}
				<span className="text-ui" id={countId}>
					{members.length === 0 ? "Nobody yet" : agentCount(members.length)}
				</span>
			</Button>
			{open ? (
				<MembersDialog
					candidates={offered}
					members={members}
					onOpenChange={setOpen}
					onSetMembers={onSetMembers}
				/>
			) : null}
		</Field>
	);
}

function MembersDialog({
	members,
	candidates,
	onSetMembers,
	onOpenChange,
}: {
	members: ChallengeDetail["members"];
	candidates: HelperChoice[];
	onSetMembers: ChallengeComposerActions["onSetMembers"];
	onOpenChange: (open: boolean) => void;
}) {
	const errorId = useId();
	const [ticked, setTicked] = useState<ReadonlyMap<string, readonly string[]>>(
		() => new Map(members.map((member) => [member.agentCode, []])),
	);
	const [saving, setSaving] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const changed =
		ticked.size !== members.length ||
		members.some((member) => !ticked.has(member.agentCode));
	const held = !changed || saving;

	const tick = (codes: string[], on: boolean) => {
		setRefusal(null);
		setTicked((now) => {
			const next = new Map(now);
			for (const code of codes) {
				if (on) next.set(code, []);
				else next.delete(code);
			}
			return next;
		});
	};

	const save = async () => {
		if (held) return;
		setSaving(true);
		try {
			const result = await onSetMembers([...ticked.keys()]);
			if (result.ok) {
				onOpenChange(false);
				return;
			}
			setRefusal(challengeRefusal(result));
		} catch {
			setRefusal(SAVE_FAILED);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="flex max-h-(--dialog-max-h) flex-col gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Members</span>
					</DialogTitle>
				</DialogHeader>
				<AttendeeTicks
					attendees={candidates}
					label="Who is in it"
					onEveryone={(on) =>
						tick(
							candidates.map((one) => one.agentCode),
							on,
						)
					}
					onOwnVariant={() => undefined}
					onTick={(code, on) => tick([code], on)}
					ownVariants={[]}
					ticked={ticked}
				/>
				<div className="empty:sr-only" role="alert">
					{refusal ? <FieldMessage id={errorId}>{refusal}</FieldMessage> : null}
				</div>
				<DialogFooter className="flex-row justify-end">
					<DialogClose asChild>
						<Button
							className="h-10 border-input px-4.5"
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
					</DialogClose>
					<Button
						aria-busy={saving}
						aria-describedby={refusal ? errorId : undefined}
						aria-disabled={held}
						className="h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)"
						onClick={save}
						type="button"
					>
						{saving ? "Saving…" : "Save"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** a group opened for renaming or removal, or the add-group box */
type GroupDialog =
	| { kind: "add" }
	| { kind: "rename"; group: ChallengeGroupDetail }
	| { kind: "remove"; group: ChallengeGroupDetail; rowCount: number };

/**
 * the rows a challenge pays for. with no groups they are one list; once it has groups each row sits
 * under its own, in the um's order, and a row in none sits under *No group* at the foot — where a
 * newly added row lands until it is given one
 */
function RowsCard({
	rows,
	groups,
	catalogue,
	occupations,
	firstDaysFromCoded,
	rescores,
	actions,
}: {
	rows: ChallengeRowDetail[];
	groups: ChallengeGroupDetail[];
	catalogue: CatalogueCategory[];
	occupations: Occupation[];
	firstDaysFromCoded: number | null;
	/** the challenge has begun, so a dial edit rescores every day already counted */
	rescores: boolean;
	actions: ChallengeComposerActions;
}) {
	const titleId = useId();
	const statusId = useId();
	const rescoreId = useId();
	const [adding, setAdding] = useState(false);
	const [dialog, setDialog] = useState<GroupDialog | null>(null);
	useFocusReturn(adding || dialog !== null);
	const [ordering, setOrdering] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	// a drop draws the new order at once and keeps it until the re-read replaces these groups
	const [held, setHeld] = useState<{
		base: ChallengeGroupDetail[];
		ids: string[];
	} | null>(null);
	// the group whose handle keeps focus once it sits at its new place
	const [followGroup, setFollowGroup] = useState<{
		id: string;
		to: number;
	} | null>(null);
	// the row whose group box keeps focus once it lands under its new heading
	const [followRow, setFollowRow] = useState<string | null>(null);
	const sensors = useReorderSensors();
	const groupById = new Map(groups.map((group) => [group.id, group]));
	const shownGroups =
		held !== null && held.base === groups
			? held.ids.flatMap((id) => groupById.get(id) ?? [])
			: groups;
	const groupIds = shownGroups.map((group) => group.id);
	const grouped = groups.length > 0;
	const grid = grouped ? groupedRowGrid : rowGrid;
	const activities = catalogue.flatMap((category) => category.activities);

	const order = async ({ active, over }: DragEndEvent) => {
		if (ordering || over === null || over.id === active.id) return;
		const groupId = String(active.id);
		const to = groupIds.indexOf(String(over.id));
		const ids = reorder(groupIds, groupIds.indexOf(groupId), to);
		setHeld({ base: groups, ids });
		setOrdering(true);
		setRefusal(null);
		try {
			const result = await actions.onOrderGroups(ids);
			if (result.ok) setFollowGroup({ id: groupId, to });
			else {
				setHeld(null);
				setRefusal(challengeRefusal(result));
			}
		} catch {
			setHeld(null);
			setRefusal(SAVE_FAILED);
		} finally {
			setOrdering(false);
		}
	};

	const move = async (rowId: string, groupId: string | null) => {
		const result = await actions.onMoveRow(rowId, groupId);
		if (result.ok) setFollowRow(rowId);
		return result;
	};

	const rowList = (listed: ChallengeRowDetail[]) => (
		<ul>
			{listed.map((row) => (
				<RowEditor
					activity={
						activities.find((activity) => activity.id === row.activityTypeId) ??
						null
					}
					firstDaysFromCoded={firstDaysFromCoded}
					followed={followRow === row.id}
					grid={grid}
					groups={groups}
					key={row.id}
					occupations={occupations}
					noteId={rescores ? rescoreId : null}
					onEdit={actions.onEditRow}
					onFollowed={() => setFollowRow(null)}
					onMove={move}
					onRemove={actions.onRemoveRow}
					row={row}
				/>
			))}
		</ul>
	);

	const ungrouped = rows.filter((row) => row.groupId === null);

	return (
		<section aria-labelledby={titleId} className="flex flex-col gap-2">
			<div className="flex flex-wrap items-end gap-3">
				<div className="mr-auto flex flex-col">
					<h2 className="font-display text-h4" id={titleId}>
						Activities and points
					</h2>
					<span className="text-note text-muted-foreground">
						Each row pays for one activity. Caps are in points; empty means no
						cap.
					</span>
					{rescores ? (
						<span className="text-note text-muted-foreground" id={rescoreId}>
							Changes here rescore every day so far.
						</span>
					) : null}
				</div>
				<Button
					className="h-10 border-input px-3.5"
					onClick={() => setDialog({ kind: "add" })}
					type="button"
					variant="outline"
				>
					<PlusIcon data-icon="inline-start" />
					Add group
				</Button>
				<Button
					className="h-10 px-3.5"
					onClick={() => setAdding(true)}
					type="button"
				>
					<PlusIcon data-icon="inline-start" />
					Add activity
				</Button>
			</div>
			{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
			<div className="empty:sr-only" id={statusId} role="status">
				{refusal ? (
					<FieldMessage id={`${statusId}-message`}>{refusal}</FieldMessage>
				) : null}
			</div>
			{rows.length === 0 && !grouped ? (
				<p className="text-ui text-muted-foreground">
					No rows yet. Add the first activity this challenge pays for.
				</p>
			) : (
				<div className={cn(card, "overflow-hidden")}>
					{/* the heads are drawn for the eye; each box carries its own name */}
					<div
						aria-hidden="true"
						className={cn(
							grid,
							"hidden bg-(--surface-muted) py-2 text-caption text-muted-foreground shadow-(--divider-bottom) md:grid",
						)}
					>
						<span>Activity</span>
						{grouped ? <span>Group</span> : null}
						<span>Points each</span>
						<span>For every</span>
						<span>Daily cap, pts</span>
						<span>Total cap, pts</span>
						<span className="w-10" />
					</div>
					{grouped ? (
						<DndContext
							accessibility={reorderAccessibility(
								(id) => groupById.get(String(id))?.name ?? "The group",
								(id) => groupIds.indexOf(String(id)),
								groupIds.length,
							)}
							collisionDetection={closestCenter}
							onDragEnd={(event) => void order(event)}
							sensors={sensors}
						>
							<ul>
								<SortableContext
									items={groupIds}
									strategy={verticalListSortingStrategy}
								>
									{shownGroups.map((group, at) => {
										const listed = rows.filter(
											(row) => row.groupId === group.id,
										);
										return (
											<SortableGroup
												focusHandle={
													followGroup?.id === group.id && followGroup.to === at
												}
												group={group}
												key={group.id}
												onFocused={() => setFollowGroup(null)}
												onRemove={() =>
													setDialog({
														kind: "remove",
														group,
														rowCount: listed.length,
													})
												}
												onRename={() => setDialog({ kind: "rename", group })}
												ordering={ordering}
												reorderable={groupIds.length > 1}
											>
												{listed.length === 0 ? (
													<p className="px-5 py-3 text-note text-muted-foreground">
														Nothing under {group.name} yet. Pick it in a row’s
														Group box.
													</p>
												) : (
													rowList(listed)
												)}
											</SortableGroup>
										);
									})}
								</SortableContext>
								{ungrouped.length === 0 ? null : (
									<li>
										<div className="flex min-h-12 items-center px-5 py-1.5 shadow-(--divider-bottom)">
											<h3 className="font-display text-subtle font-semibold text-muted-foreground">
												No group
											</h3>
										</div>
										{rowList(ungrouped)}
									</li>
								)}
							</ul>
						</DndContext>
					) : (
						rowList(rows)
					)}
				</div>
			)}
			{adding ? (
				<AddRowDialog
					catalogue={catalogue}
					firstDaysFromCoded={firstDaysFromCoded}
					groups={groups}
					occupations={occupations}
					onAdd={actions.onAddRow}
					onAddOnTheSpot={actions.onAddRowOnTheSpot}
					onMoveRow={actions.onMoveRow}
					onOpenChange={setAdding}
				/>
			) : null}
			{dialog?.kind === "add" ? (
				<GroupNameDialog
					onOpenChange={() => setDialog(null)}
					onSave={actions.onAddGroup}
					savedMessage={(name) => `“${name}” added.`}
					savingLabel="Adding…"
					submitLabel="Add group"
					title="Add a group"
				/>
			) : null}
			{dialog?.kind === "rename" ? (
				<GroupNameDialog
					initialName={dialog.group.name}
					onOpenChange={() => setDialog(null)}
					onSave={(name) => actions.onRenameGroup(dialog.group.id, name)}
					savingLabel="Renaming…"
					submitLabel="Rename"
					title={`Rename ${dialog.group.name}`}
				/>
			) : null}
			{dialog?.kind === "remove" ? (
				<ConfirmDialog
					confirmLabel="Remove group"
					confirmingLabel="Removing…"
					description={
						dialog.rowCount === 0
							? null
							: `Its ${dialog.rowCount === 1 ? "row stays" : `${dialog.rowCount} rows stay`} in the challenge, under No group.`
					}
					onAct={async () =>
						refusalLine(await actions.onRemoveGroup(dialog.group.id))
					}
					onOpenChange={() => setDialog(null)}
					title={`Remove the ${dialog.group.name} group?`}
					tone="plain"
				/>
			) : null}
		</section>
	);
}

/** a group as one list item, lifted by the handle in its heading and carrying its rows along */
function SortableGroup({
	group,
	reorderable,
	ordering,
	focusHandle,
	onFocused,
	onRename,
	onRemove,
	children,
}: {
	group: ChallengeGroupDetail;
	/** it has another group to trade places with, so it carries a handle */
	reorderable: boolean;
	/** a reorder is in flight: every handle holds until it lands */
	ordering: boolean;
	/** set once this group sits at the place it was dropped at */
	focusHandle: boolean;
	onFocused: () => void;
	onRename: () => void;
	onRemove: () => void;
	children: ReactNode;
}) {
	const sortable = useSortable({
		id: group.id,
		disabled: { draggable: !reorderable || ordering },
	});
	return (
		<SortableItem
			className="not-last:shadow-(--divider-bottom)"
			sortable={sortable}
		>
			<GroupHead
				focusHandle={focusHandle}
				name={group.name}
				onFocused={onFocused}
				onRemove={onRemove}
				onRename={onRename}
				sortable={reorderable ? sortable : null}
			/>
			{children}
		</SortableItem>
	);
}

/** a group heading over its rows, with its order, its name and its removal */
function GroupHead({
	name,
	sortable,
	focusHandle,
	onFocused,
	onRename,
	onRemove,
}: {
	name: string;
	/** the group's drag, when it has another group to trade places with */
	sortable: ReturnType<typeof useSortable> | null;
	/** the handle takes focus, set once this group sits at the place it was dropped at */
	focusHandle: boolean;
	onFocused: () => void;
	onRename: () => void;
	onRemove: () => void;
}) {
	const handle = useRef<HTMLButtonElement>(null);
	// a moved group is a moved node, and the handle it was moved by loses focus with it
	useEffect(() => {
		if (!focusHandle) return;
		handle.current?.focus();
		onFocused();
	}, [focusHandle, onFocused]);

	return (
		<div className="flex min-h-12 items-center gap-1 py-1 pr-3 pl-5 shadow-(--divider-bottom)">
			<h3 className="mr-auto min-w-0 truncate font-display text-subtle font-semibold">
				{name}
			</h3>
			{sortable === null ? null : (
				<ReorderHandle
					className="size-10"
					focusRef={handle}
					name={name}
					sortable={sortable}
				/>
			)}
			<Button
				aria-label={`Rename ${name}`}
				className="size-10 text-muted-foreground"
				onClick={onRename}
				type="button"
				variant="ghost"
			>
				<PencilIcon />
			</Button>
			<Button
				aria-label={`Remove the ${name} group`}
				className="size-10 text-muted-foreground"
				onClick={onRemove}
				type="button"
				variant="ghost"
			>
				<XIcon />
			</Button>
		</div>
	);
}

const DIALS: { name: keyof DialsText; label: string; placeholder?: string }[] =
	[
		{ name: "pointsEach", label: "Points each" },
		{ name: "forEveryN", label: "For every", placeholder: "1" },
		{ name: "dailyCap", label: "Daily cap, pts", placeholder: "none" },
		{ name: "totalCap", label: "Total cap, pts", placeholder: "none" },
	];

/**
 * one composed row, its dials editable in place. a change writes when focus leaves the row or on
 * Enter, so tabbing across four boxes is one save rather than four
 */
function RowEditor({
	row,
	activity,
	firstDaysFromCoded,
	grid,
	groups,
	occupations,
	noteId,
	followed,
	onFollowed,
	onEdit,
	onMove,
	onRemove,
}: {
	row: ChallengeRowDetail;
	/** the row's activity as the catalogue holds it, whose axes its details come from */
	activity: CatalogueActivity | null;
	/** the challenge's own window, drawn on every row; no row can leave it */
	firstDaysFromCoded: number | null;
	/** the row table's columns, which gain a group once the challenge has one */
	grid: string;
	groups: ChallengeGroupDetail[];
	occupations: Occupation[];
	/** the card's line on what a dial edit does, which each dial points at; null where it says nothing */
	noteId: string | null;
	/** the row just moved under another heading: its group box takes focus back once it lands */
	followed: boolean;
	onFollowed: () => void;
	onEdit: ChallengeComposerActions["onEditRow"];
	onMove: ChallengeComposerActions["onMoveRow"];
	onRemove: ChallengeComposerActions["onRemoveRow"];
}) {
	const ids = useId();
	const { name, details } = rowBaseName(row, occupations);
	const chips =
		firstDaysFromCoded === null
			? details
			: [...details, firstDaysChip(firstDaysFromCoded)];
	const nameId = `${ids}-name`;
	// a dial is named for its column, its row and the row's details, so two Post rows read apart
	const detailsId = `${ids}-details`;
	const rowName = `${nameId} ${detailsId}`;
	const statusId = `${ids}-status`;
	const saved = useSaveConfirmation();
	const [removing, setRemoving] = useState(false);
	const [detailing, setDetailing] = useState(false);
	useFocusReturn(removing || detailing);
	const {
		register,
		handleSubmit,
		getValues,
		reset,
		setError,
		clearErrors,
		formState,
	} = useForm<DialsText, unknown, Dials>({
		resolver: zodResolver(dialsForm),
		defaultValues: dialsText(row),
		// the row saves on its way out; pulling focus back into it would trap a tab past
		shouldFocusError: false,
	});
	const { errors, isDirty, isSubmitting } = formState;

	const save = handleSubmit(async (dials) => {
		try {
			const refusal = refusalLine(
				await onEdit(row.id, {
					...dials,
					variantIds: row.variants.map((variant) => variant.id),
					rule: row.rule,
				}),
			);
			if (refusal) {
				setError("root", { message: refusal });
				return;
			}
			// what was saved is the new baseline, so leaving the row again writes nothing
			reset(getValues());
			saved.confirm();
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	const [moving, setMoving] = useState<string | null>(null);
	const [moveRefusal, setMoveRefusal] = useState<string | null>(null);
	const groupBox = useRef<HTMLButtonElement>(null);
	// a row moved under another heading is a new node there, so focus is handed back to its box
	useEffect(() => {
		if (!followed) return;
		groupBox.current?.focus();
		onFollowed();
	}, [followed, onFollowed]);

	const move = async (next: string) => {
		setMoving(next);
		setMoveRefusal(null);
		try {
			const refusal = refusalLine(
				await onMove(row.id, next === NO_GROUP ? null : next),
			);
			if (refusal) setMoveRefusal(refusal);
		} catch {
			setMoveRefusal(SAVE_FAILED);
		} finally {
			setMoving(null);
		}
	};

	const firstError = DIALS.map((dial) => errors[dial.name]?.message).find(
		Boolean,
	);
	const problem = firstError ?? errors.root?.message ?? moveRefusal;

	return (
		<li className="not-last:shadow-(--divider-bottom)">
			<form
				className={cn(grid, "py-3 md:py-2")}
				noValidate
				onBlur={(event) => {
					if (event.currentTarget.contains(event.relatedTarget)) return;
					if (isDirty && !isSubmitting) void save();
				}}
				onChange={() => {
					saved.clear();
					if (errors.root) clearErrors("root");
				}}
				onSubmit={(event) => {
					if (isSubmitting) event.preventDefault();
					else void save(event);
				}}
			>
				<span className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-1">
					<span className="flex min-w-0 flex-1 flex-col gap-1">
						<span className="truncate text-ui font-semibold" id={nameId}>
							{name}
						</span>
						{chips.length === 0 ? null : (
							<ul className="flex flex-wrap gap-1" id={detailsId}>
								{chips.map((chip) => (
									<li className={detailChip} key={chip}>
										{chip}
									</li>
								))}
							</ul>
						)}
					</span>
					<Button
						aria-label={`Edit the details of ${name}`}
						className="size-10 text-muted-foreground"
						onClick={() => setDetailing(true)}
						type="button"
						variant="ghost"
					>
						<SlidersHorizontalIcon />
					</Button>
					<RemoveButton
						className="md:hidden"
						name={name}
						onPress={() => setRemoving(true)}
					/>
				</span>
				{groups.length === 0 ? null : (
					<div className="col-span-2 flex flex-col gap-1 md:col-span-1">
						{/* drawn on a phone, where no column head names the box */}
						<span
							className="text-note font-medium md:sr-only"
							id={`${ids}-group-label`}
						>
							Group
						</span>
						<Select
							onValueChange={(next) => void move(next)}
							value={moving ?? row.groupId ?? NO_GROUP}
						>
							<SelectTrigger
								aria-busy={moving !== null}
								aria-labelledby={`${ids}-group-label ${rowName}`}
								className="w-full px-3 data-[size=default]:h-10"
								ref={groupBox}
							>
								{/* the role sits on a child: the vendored trigger sets its own size */}
								<SelectValue className="text-ui" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{groups.map((group) => (
										<SelectItem key={group.id} value={group.id}>
											{group.name}
										</SelectItem>
									))}
									<SelectItem value={NO_GROUP}>No group</SelectItem>
								</SelectGroup>
							</SelectContent>
						</Select>
					</div>
				)}
				{DIALS.map((dial) => {
					const id = `${ids}-${dial.name}`;
					return (
						<div className="flex flex-col gap-1" key={dial.name}>
							{/* drawn on a phone, where no column head names the box */}
							<span
								className="text-note font-medium md:sr-only"
								id={`${id}-label`}
							>
								{dial.label}
							</span>
							<Input
								{...register(dial.name)}
								aria-describedby={
									[problem && statusId, noteId].filter(Boolean).join(" ") ||
									undefined
								}
								aria-invalid={errors[dial.name] ? true : undefined}
								// the heads name the column; the row names which one
								aria-labelledby={`${id}-label ${rowName}`}
								autoComplete="off"
								className={cn(box, "w-full")}
								id={id}
								inputMode="numeric"
								placeholder={dial.placeholder}
							/>
						</div>
					);
				})}
				<RemoveButton
					className="max-md:hidden"
					name={name}
					onPress={() => setRemoving(true)}
				/>
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div
					className="col-span-full empty:sr-only"
					id={statusId}
					role="status"
				>
					{problem ? (
						<FieldMessage id={`${statusId}-message`}>{problem}</FieldMessage>
					) : isSubmitting ? (
						<span className="text-note text-muted-foreground">Saving…</span>
					) : saved.showing ? (
						<span className="text-note text-muted-foreground">Saved</span>
					) : null}
				</div>
				{/* enter in a box submits the row; the press itself is never drawn */}
				<button className="sr-only" tabIndex={-1} type="submit">
					Save {name}
				</button>
			</form>
			{removing ? (
				<ConfirmDialog
					confirmLabel="Remove"
					confirmingLabel="Removing…"
					description={null}
					onAct={async () => refusalLine(await onRemove(row.id))}
					onOpenChange={setRemoving}
					title={`Remove ${details.length === 0 ? name : `${name}, ${details.join(", ")}`}?`}
				/>
			) : null}
			{detailing ? (
				<RowDetailsDialog
					activity={activity}
					name={name}
					occupations={occupations}
					onEdit={onEdit}
					onOpenChange={setDetailing}
					row={row}
				/>
			) : null}
		</li>
	);
}

function RemoveButton({
	name,
	onPress,
	className,
}: {
	name: string;
	onPress: () => void;
	className?: string;
}) {
	return (
		<Button
			aria-label={`Remove ${name}`}
			className={cn("size-10", dangerGhost, className)}
			onClick={onPress}
			type="button"
			variant="destructive"
		>
			<XIcon />
		</Button>
	);
}
