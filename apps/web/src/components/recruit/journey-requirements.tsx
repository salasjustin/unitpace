import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { LockIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { EXAM_ROUTES, type ExamRoute } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import { FieldMessage } from "@/components/form/field-message";
import {
	ReorderHandle,
	reorder,
	reorderAccessibility,
	SortableItem,
	useReorderSensors,
} from "@/components/reorder/sortable";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
} from "@/components/ui/select";
import { useFocusReturn } from "@/components/use-focus-return";
import type { JourneyItemKind } from "@/db/schema";
import { cn } from "@/lib/utils";
import type {
	AddJourneyItemResult,
	JourneyGroup,
	JourneyItem,
	MoveJourneyItemResult,
	RenameJourneyItemResult,
	ReorderJourneyItemsResult,
} from "@/recruit/journey.server";
import {
	AddRequirementDialog,
	EditRequirementDialog,
	type RequirementEntry,
} from "./journey-dialogs";
import { refusalIn, refusalWording } from "./journey-refusals";

export interface JourneyRequirementsProps {
	/** the eight groups in the funnel's order, each holding its items in the admin's order */
	journey: JourneyGroup[];
	onAdd: (
		entry: RequirementEntry & { group: RecruitmentGroup },
	) => Promise<AddJourneyItemResult>;
	onRename: (entry: {
		itemId: string;
		name: string;
		note: string | null;
	}) => Promise<RenameJourneyItemResult>;
	/** every item the group holds, in the new order */
	onReorder: (entry: {
		group: RecruitmentGroup;
		orderedIds: string[];
	}) => Promise<ReorderJourneyItemsResult>;
	onMove: (entry: {
		itemId: string;
		toGroup: RecruitmentGroup;
	}) => Promise<MoveJourneyItemResult>;
	className?: string;
}

/** what a recruit's page records against the item, where it records more than a tick */
const RECORDS: Partial<Record<JourneyItemKind, string>> = {
	dated: "date per recruit",
	payment: "date and OR number",
	"coded-on": "from the Agent List import",
	"agent-code": "typed by the admin",
};

const isFixed = (kind: JourneyItemKind) =>
	kind === "coded-on" || kind === "agent-code";

const routeName = new Map<ExamRoute, string>(
	EXAM_ROUTES.map((route) => [route.id, route.name]),
);

const inList = new Intl.ListFormat("en", { type: "conjunction" });

type Press = "reorder" | "group";

/**
 * a write that landed: the press to hand focus back to, and where the re-read will draw the item.
 * the row takes focus once it is drawn there, not when the answer arrives, which can be a render
 * ahead of the journey it re-read
 */
type Landed = {
	itemId: string;
	press: Press;
	group: RecruitmentGroup;
	/** its place within the group after a reorder; a move lands it last */
	index?: number;
};

type Opened =
	| { kind: "add"; group: JourneyGroup }
	| { kind: "edit"; item: JourneyItem; group: JourneyGroup };

/**
 * the journey every recruit walks, as the admin composes it: the funnel's eight groups, fixed, and
 * the requirements inside them, numbered across the whole journey. no requirement is deleted and no
 * group is added, renamed or removed; the coding pair stays where it is
 */
export function JourneyRequirements({
	journey,
	onAdd,
	onRename,
	onReorder,
	onMove,
	className,
}: JourneyRequirementsProps) {
	const [opened, setOpened] = useState<Opened | null>(null);
	useFocusReturn(opened !== null);
	const [landed, setLanded] = useState<Landed | null>(null);
	const close = () => setOpened(null);

	let next = 1;
	const firstNumber = journey.map((group) => {
		const first = next;
		next += group.items.length;
		return first;
	});

	return (
		<div className={cn("flex flex-col gap-5", className)}>
			<div className="flex flex-col gap-6">
				{journey.map((group, index) => (
					<GroupSection
						firstNumber={firstNumber[index] ?? 1}
						group={group}
						key={group.id}
						landed={landed}
						onAdd={() => setOpened({ kind: "add", group })}
						onFocused={() => setLanded(null)}
						onMove={async (item, toGroup) => {
							const refusal = refusalIn(
								await onMove({ itemId: item.id, toGroup }),
							);
							if (refusal === null) {
								setLanded({ itemId: item.id, press: "group", group: toGroup });
							}
							return refusal === null
								? null
								: refusalWording(refusal, nameOf(journey, toGroup));
						}}
						onEdit={(item) => setOpened({ kind: "edit", item, group })}
						onReorder={async (item, orderedIds) => {
							const refusal = refusalIn(
								await onReorder({ group: group.id, orderedIds }),
							);
							if (refusal === null) {
								setLanded({
									itemId: item.id,
									press: "reorder",
									group: group.id,
									index: orderedIds.indexOf(item.id),
								});
							}
							return refusal === null
								? null
								: refusalWording(refusal, group.name);
						}}
						otherGroups={journey.filter((other) => other.id !== group.id)}
					/>
				))}
			</div>

			{opened?.kind === "add" ? (
				<AddRequirementDialog
					groupName={opened.group.name}
					onOpenChange={close}
					onSave={async (entry) =>
						refusalIn(await onAdd({ group: opened.group.id, ...entry }))
					}
				/>
			) : null}

			{opened?.kind === "edit" ? (
				<EditRequirementDialog
					groupName={opened.group.name}
					name={opened.item.name}
					note={opened.item.note}
					onOpenChange={close}
					onSave={async (entry) =>
						refusalIn(await onRename({ itemId: opened.item.id, ...entry }))
					}
				/>
			) : null}
		</div>
	);
}

const nameOf = (journey: JourneyGroup[], id: RecruitmentGroup) =>
	journey.find((group) => group.id === id)?.name ?? "That group";

/** a write a row makes: the refusal's wording, or null once it landed */
type RowWrite = Promise<string | null>;

const SAVE_FAILED = "That didn’t save. Try again.";

function GroupSection({
	group,
	firstNumber,
	otherGroups,
	landed,
	onFocused,
	onAdd,
	onEdit,
	onReorder,
	onMove,
}: {
	group: JourneyGroup;
	/** the journey-wide number of the group's first item */
	firstNumber: number;
	otherGroups: JourneyGroup[];
	landed: Landed | null;
	onFocused: () => void;
	onAdd: () => void;
	onEdit: (item: JourneyItem) => void;
	onReorder: (item: JourneyItem, orderedIds: string[]) => RowWrite;
	onMove: (item: JourneyItem, toGroup: RecruitmentGroup) => RowWrite;
}) {
	const headingId = useId();
	const sensors = useReorderSensors();
	// a drop draws the new order at once and keeps it until the re-read replaces these items
	const [held, setHeld] = useState<{
		base: JourneyItem[];
		ids: string[];
	} | null>(null);
	const [writing, setWriting] = useState<string | null>(null);
	const [refused, setRefused] = useState<{
		itemId: string;
		text: string;
	} | null>(null);
	const byId = new Map(group.items.map((item) => [item.id, item]));
	const items =
		held !== null && held.base === group.items
			? held.ids.flatMap((id) => byId.get(id) ?? [])
			: group.items;
	const ids = items.map((item) => item.id);
	const movable = items.filter((item) => !isFixed(item.kind)).length > 1;

	const drop = async ({ active, over }: DragEndEvent) => {
		const item = byId.get(String(active.id));
		if (
			writing !== null ||
			item === undefined ||
			over === null ||
			over.id === active.id
		)
			return;
		const next = reorder(
			ids,
			ids.indexOf(item.id),
			ids.indexOf(String(over.id)),
		);
		// nothing is ordered past a coding item, so a drop that would is held rather than refused
		const crossesFixed = items.some(
			(entry, index) => isFixed(entry.kind) && next[index] !== entry.id,
		);
		if (crossesFixed) return;
		setHeld({ base: group.items, ids: next });
		setWriting(item.id);
		setRefused(null);
		try {
			const text = await onReorder(item, next);
			if (text !== null) {
				setHeld(null);
				setRefused({ itemId: item.id, text });
			}
		} catch {
			setHeld(null);
			setRefused({ itemId: item.id, text: SAVE_FAILED });
		} finally {
			setWriting(null);
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<h2
				className="flex min-h-11 items-center font-display text-large"
				id={headingId}
			>
				{group.name}
			</h2>
			<section
				aria-labelledby={headingId}
				className="overflow-hidden rounded-lg bg-card frame"
			>
				{group.items.length === 0 ? (
					<p className="px-4 py-3.5 text-note text-muted-foreground">
						No requirements in this group yet.
					</p>
				) : (
					<DndContext
						accessibility={reorderAccessibility(
							(id) => byId.get(String(id))?.name ?? "The requirement",
							(id) => ids.indexOf(String(id)),
							ids.length,
						)}
						collisionDetection={closestCenter}
						onDragEnd={(event) => void drop(event)}
						sensors={sensors}
					>
						<SortableContext items={ids} strategy={verticalListSortingStrategy}>
							<ol>
								{items.map((item, index) => (
									<RequirementRow
										focus={landedAt(landed, item, group.id, index)}
										item={item}
										key={item.id}
										number={firstNumber + index}
										onFocused={onFocused}
										onMove={(toGroup) => onMove(item, toGroup)}
										onEdit={() => onEdit(item)}
										otherGroups={otherGroups}
										reorderable={movable && !isFixed(item.kind)}
										reordering={writing === item.id}
										reorderHeld={writing !== null}
										reorderRefusal={
											refused?.itemId === item.id ? refused.text : null
										}
									/>
								))}
							</ol>
						</SortableContext>
					</DndContext>
				)}
				<div
					className={cn(
						"px-4 pt-2.5 pb-3.5",
						items.length > 0 && "border-t border-border",
					)}
				>
					<Button
						aria-label={`Add requirement to ${group.name}`}
						className="h-11 border-input px-3.5 pointer-fine:h-9"
						onClick={onAdd}
						type="button"
						variant="outline"
					>
						Add requirement
					</Button>
				</div>
			</section>
		</div>
	);
}

const landedAt = (
	landed: Landed | null,
	item: JourneyItem,
	group: RecruitmentGroup,
	index: number,
): Press | null =>
	landed !== null &&
	landed.itemId === item.id &&
	landed.group === group &&
	(landed.index === undefined || landed.index === index)
		? landed.press
		: null;

function RequirementRow({
	item,
	number,
	otherGroups,
	reorderable,
	reordering,
	reorderHeld,
	reorderRefusal,
	focus,
	onFocused,
	onEdit,
	onMove,
}: {
	item: JourneyItem;
	number: number;
	otherGroups: JourneyGroup[];
	/** it has a neighbour to trade places with, so it carries a handle */
	reorderable: boolean;
	/** its own drop is being written */
	reordering: boolean;
	/** a drop in its group is being written: every handle there holds until it lands */
	reorderHeld: boolean;
	reorderRefusal: string | null;
	/** the press to take focus back to, once the write it made has been re-read */
	focus: Press | null;
	onFocused: () => void;
	onEdit: () => void;
	onMove: (toGroup: RecruitmentGroup) => RowWrite;
}) {
	const refusalId = useId();
	const [pending, setPending] = useState<Press | null>(null);
	const [refusal, setRefusal] = useState<{ press: Press; text: string } | null>(
		null,
	);
	const handle = useRef<HTMLButtonElement>(null);
	const groupPress = useRef<HTMLButtonElement>(null);
	const fixed = isFixed(item.kind);
	const sortable = useSortable({
		id: item.id,
		disabled: fixed || { draggable: !reorderable || reorderHeld },
	});
	const records = RECORDS[item.kind];
	// the seeded gloss on the coding pair says what their hints already do
	const note = item.note === records ? null : item.note;

	// a reorder redraws the row in its new place and a move redraws it in another group, either of
	// which can drop the focus the press held
	useEffect(() => {
		if (focus === null) return;
		const press = { reorder: handle, group: groupPress }[focus];
		press.current?.focus();
		onFocused();
	}, [focus, onFocused]);

	const write = async (press: Press, send: () => RowWrite) => {
		if (pending !== null) return;
		setPending(press);
		setRefusal(null);
		try {
			const text = await send();
			if (text !== null) setRefusal({ press, text });
		} catch {
			setRefusal({ press, text: SAVE_FAILED });
		} finally {
			setPending(null);
		}
	};
	const describedBy = (press: Press) =>
		refusal?.press === press ? refusalId : undefined;
	const refusalText = refusal?.text ?? reorderRefusal;

	return (
		<SortableItem
			className="flex flex-wrap items-center gap-2 px-4 py-3.5 not-last:shadow-(--divider-bottom)"
			sortable={sortable}
		>
			<span className="w-6 shrink-0 text-ui font-semibold text-muted-foreground tabular-nums">
				{number}
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<div className="flex flex-wrap items-center gap-2">
					<span className="text-ui font-semibold">{item.name}</span>
					{fixed ? (
						<span
							aria-label="Fixed"
							className="flex text-muted-foreground"
							role="img"
						>
							<LockIcon aria-hidden="true" className="size-4" />
						</span>
					) : null}
					{records ? <span className={pill}>{records}</span> : null}
				</div>
				{note ? (
					<p className="text-note text-muted-foreground">{note}</p>
				) : null}
				{item.routes.length > 0 ? (
					<p className="text-note text-muted-foreground">
						Only on{" "}
						{inList.format(
							item.routes.map((route) => routeName.get(route) ?? route),
						)}
					</p>
				) : null}
			</div>

			{fixed ? null : (
				<div className="ml-auto flex shrink-0 items-center gap-0.5 max-md:basis-full max-md:justify-end">
					<Button
						aria-label={`Edit ${item.name}`}
						className={rowPress}
						onClick={onEdit}
						type="button"
						variant="ghost"
					>
						Edit
					</Button>
					{reorderable ? (
						<ReorderHandle
							busy={reordering}
							className={iconPress}
							describedBy={
								refusal === null && reorderRefusal !== null
									? refusalId
									: undefined
							}
							focusRef={handle}
							name={item.name}
							sortable={sortable}
						/>
					) : null}
					<Select
						onValueChange={(toGroup) =>
							void write("group", () => onMove(toGroup as RecruitmentGroup))
						}
						value=""
					>
						<SelectTrigger
							aria-busy={pending === "group"}
							aria-describedby={describedBy("group")}
							aria-label={`Move ${item.name} to another group`}
							className={groupTrigger}
							ref={groupPress}
						>
							{/* the role sits on a child: the vendored trigger's text-sm would win */}
							<span className="text-caption">Group</span>
						</SelectTrigger>
						{/* item-aligned places the list only against a SelectValue, which this trigger has none of */}
						<SelectContent position="popper">
							<SelectGroup>
								{otherGroups.map((group) => (
									<SelectItem key={group.id} value={group.id}>
										{group.name}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</div>
			)}

			{refusalText === null ? null : (
				<div className="flex basis-full justify-end">
					<div className="max-w-(--field-w)">
						<FieldMessage id={refusalId}>{refusalText}</FieldMessage>
					</div>
				</div>
			)}
		</SortableItem>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// 44px on a finger, the board's 32px on a mouse
const rowPress = cn("h-11 px-2.5 pointer-fine:h-8");

const iconPress = cn("size-11 pointer-fine:size-8");

const groupTrigger = cn(
	"gap-1 px-2 text-(--text-subtle)",
	"data-[size=default]:h-11 pointer-fine:data-[size=default]:h-8",
);

const pill = cn(
	"rounded-pill bg-secondary px-2 py-px text-tab font-semibold text-(--text-subtle)",
);
