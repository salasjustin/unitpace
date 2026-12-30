import { zodResolver } from "@hookform/resolvers/zod";
import { SearchIcon, XIcon } from "lucide-react";
import {
	Fragment,
	type RefObject,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type FieldErrors,
	type UseFormRegisterReturn,
	useForm,
} from "react-hook-form";
import type * as z from "zod";
import type {
	PersistencyInput,
	PersistencyLine,
	PersistencyMonth,
} from "@/carrier/persistency.server";
import { persistencyCardInput } from "@/carrier/persistency-inputs";
import { shortDayLabel } from "@/components/agent/format";
import { dangerSolid } from "@/components/danger-press";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	CardSave,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { monthYearLabel } from "./format";
import {
	PERSISTENCY_ORDERS,
	type PersistencyOrder,
	persistencyRows,
} from "./persistency-view";

type CardFormInput = z.input<typeof persistencyCardInput>;
type CardValues = z.output<typeof persistencyCardInput>;

export interface PersistencyCardProps {
	/** the month on screen, as `readPersistencyMonth` returns it */
	month: PersistencyMonth;
	/** the pickable months, newest first; the route decides how far back */
	months: readonly string[];
	onPickMonth: (month: string) => void;
	/** true while the picked month's read is still in flight */
	pending: boolean;
	onSave: (entries: PersistencyInput[]) => Promise<void>;
	className?: string;
}

const SAVE_FAILED = "The rates didn't save. Try again.";

const FROM_PRU = "From Pru";

/**
 * persistency is the one figure no import can produce: it is copied by hand off pru's statement,
 * once a month, one rate per agent (spec/metrics.md §Persistency is typed in, monthly, per agent).
 *
 * the boxes are seeded from the month handed down, so a new month is a new form rather than a
 * reset — a reset restores the mount-time seed, which by then is the month the admin just left.
 */
export function PersistencyCard(props: PersistencyCardProps) {
	return <MonthCard key={props.month.month} {...props} />;
}

function MonthCard({
	month,
	months,
	onPickMonth,
	pending,
	onSave,
	className,
}: PersistencyCardProps) {
	const titleId = useId();
	const rateHeadId = useId();
	const boxId = useId();
	const saved = useSaveConfirmation();
	// the month a confirm is standing between, null while nothing is being left
	const [leavingTo, setLeavingTo] = useState<string | null>(null);
	const monthTrigger = useRef<HTMLButtonElement>(null);
	// the search and the sort only choose which boxes are drawn and in what order: every box stays
	// in the form, so a rate typed and then searched past is still saved
	const [query, setQuery] = useState("");
	const [order, setOrder] = useState<PersistencyOrder>("name");
	const rows = useMemo(
		() => persistencyRows(month.entries, query, order),
		[month.entries, query, order],
	);
	const searching = query.trim().length > 0;
	const searchBox = useRef<HTMLInputElement>(null);
	// the refused box a failed save has to reach, focused once the cleared search has drawn it
	const [revealing, setRevealing] = useState<number | null>(null);

	const {
		register,
		handleSubmit,
		reset,
		getValues,
		setError,
		clearErrors,
		setFocus,
		formState,
	} = useForm<CardFormInput, unknown, CardValues>({
		resolver: zodResolver(persistencyCardInput),
		defaultValues: { rates: month.entries.map(seedRate) },
		// the form can only focus a box that is drawn, and the search may hide the refused one
		shouldFocusError: false,
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState) || pending;

	useEffect(() => {
		if (revealing === null) return;
		setFocus(`rates.${revealing}`);
		setRevealing(null);
	}, [revealing, setFocus]);

	// the first refused box in the order on screen; when the search hides every one, the search goes
	// so the first in the unsearched order is drawn to be focused
	const reachRefused = (refused: FieldErrors<CardFormInput>) => {
		const isRefused = (index: number) => refused.rates?.[index] !== undefined;
		const drawn = rows.find(isRefused);
		if (drawn !== undefined) return setRevealing(drawn);
		setQuery("");
		const hidden = persistencyRows(month.entries, "", order).find(isRefused);
		if (hidden !== undefined) setRevealing(hidden);
	};

	const save = handleSubmit(async ({ rates }) => {
		clearErrors("root");
		try {
			await onSave(changedEntries(rates, month.entries));
			// what was saved is the new baseline, so Save goes quiet again until the next edit
			reset(getValues());
			saved.confirm();
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	}, reachRefused);

	// an unsaved rate is nowhere else: the route answers a pick with a different month's lines, so
	// the edit has to be asked about before it goes rather than found missing afterwards
	const pick = (next: string) => {
		// re-picking the month already on screen leaves nothing, so it must not raise the question
		if (next === month.month) return;
		if (formState.isDirty) setLeavingTo(next);
		else onPickMonth(next);
	};

	const monthPicker =
		(
			/*
			 * the picker is the one control the pending read does not hold: it is what caused the
			 * read, so holding it would leave a mis-picked month with no way back
			 */
			<MonthSelect
				month={month.month}
				months={months}
				onPick={pick}
				triggerRef={monthTrigger}
			/>
		);

	return (
		<section
			aria-busy={pending}
			aria-labelledby={titleId}
			className={cn("flex flex-col gap-2", className)}
		>
			{month.entries.length === 0 ? (
				<>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<h2 className="font-display text-h4" id={titleId}>
							Persistency
						</h2>
						{monthPicker}
					</div>
					<div className="flex flex-col gap-4.5 overflow-hidden rounded-md bg-card pb-6 frame">
						<div className="px-5 pt-6">
							<Empty>
								<EmptyHeader>
									<EmptyTitle>
										{/* the role sits on a child: the vendored title's cn would drop it */}
										<span className="text-h4">Nobody to enter a rate for</span>
									</EmptyTitle>
									<EmptyDescription>
										<span className="text-subtle">
											No agent was in force over {monthYearLabel(month.month)}.
											Import the Agent List, or pick a month the unit was
											selling in.
										</span>
									</EmptyDescription>
								</EmptyHeader>
							</Empty>
						</div>
						<p className="flex flex-wrap gap-x-2.5 px-5 text-caption text-muted-foreground">
							{captionParts(month).map((part, index) => (
								<Fragment key={part}>
									{index > 0 ? " " : null}
									<span>{part}</span>
								</Fragment>
							))}
						</p>
					</div>
				</>
			) : (
				<SaveForm
					className="gap-2"
					held={held}
					onEdit={saved.clear}
					onSubmit={save}
				>
					{/* *Save rates* and *Last edited* head the screen: the table below can be long, and a search
					    or a sort must never take the press out of reach. phone: the press sits at the title's
					    right with the day under the title */}
					<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 md:flex md:flex-wrap md:gap-x-4">
						<h2 className="font-display text-h4 md:mr-auto" id={titleId}>
							Persistency
						</h2>
						{month.lastEdit ? (
							<span className="col-start-1 row-start-2 text-note text-(--slate-600)">
								Last edited {shortDayLabel(month.lastEdit.at)}
							</span>
						) : null}
						<div className="col-start-2 row-span-2 row-start-1">
							<CardSave
								errorId={`${boxId}-save-error`}
								held={held}
								label="Save rates"
								refusal={errors.root?.message}
								saved={saved.showing}
								saving={isSubmitting}
							/>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-3 pb-2">
						{monthPicker}
						<div className="relative flex basis-full items-center max-md:order-first md:max-w-(--field-w) md:min-w-(--select-w) md:flex-1 md:basis-auto">
							<SearchIcon
								aria-hidden="true"
								className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
							/>
							{/* md: keeps phones at 16px against iOS focus zoom; ! beats the vendored input's md:text-sm */}
							<Input
								aria-label="Search agents"
								className="h-9 pl-9 pr-10 md:text-subtle!"
								onChange={(event) => setQuery(event.target.value)}
								// Enter in a search is not a save
								onKeyDown={(event) => {
									if (event.key === "Enter") event.preventDefault();
								}}
								placeholder="Agent name"
								ref={searchBox}
								value={query}
							/>
							{searching ? (
								<button
									aria-label="Clear search"
									className="absolute right-1.5 grid size-6 place-items-center rounded-sm outline-none after:absolute after:-inset-2.5 focus-visible:shadow-(--ring-focus)"
									// the press goes with the query it clears, so focus goes where the next one is typed
									onClick={() => {
										setQuery("");
										searchBox.current?.focus();
									}}
									type="button"
								>
									<XIcon aria-hidden="true" className="size-3.5" />
								</button>
							) : null}
						</div>
						<OrderSelect onPick={setOrder} order={order} />
						<p
							className="basis-full text-note text-(--slate-600) md:basis-auto"
							role="status"
						>
							{searching ? matchLabel(rows.length) : null}
						</p>
					</div>

					{/* the table runs edge to edge; what surrounds it is inset to match the cells */}
					<div className="flex flex-col gap-4.5 overflow-hidden rounded-md bg-card pb-6 frame">
						<Table aria-label="Persistency by agent">
							{/* below md each row stacks, the name over its box, so the rates the sort orders are in view */}
							<TableHeader className="bg-(--surface-muted) text-caption max-md:hidden">
								<TableRow>
									<TableHead className={headCell}>Agent</TableHead>
									<TableHead className={headCell} id={rateHeadId}>
										Rate (%)
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.length === 0 ? (
									<TableRow>
										<TableCell
											className={cn(cell, "text-subtle text-muted-foreground")}
											colSpan={2}
										>
											No one matches that search.
										</TableCell>
									</TableRow>
								) : (
									rows.map((index) => {
										const line = month.entries[index];
										if (!line) return null;
										return (
											<TableRow
												className="max-md:flex max-md:flex-col max-md:gap-2 max-md:px-5 max-md:py-3"
												key={line.agentCode}
											>
												<TableCell className={cn(cell, "text-ui max-md:p-0")}>
													{/* the box is labelled by the name alone; the code beside it stays out of the label */}
													<span className="flex flex-wrap items-baseline gap-x-2">
														<span id={`${boxId}-${line.agentCode}-name`}>
															{line.name}
														</span>
														<span className="font-mono text-caption text-muted-foreground">
															{line.agentCode}
														</span>
													</span>
												</TableCell>
												<TableCell className={cn(cell, "max-md:p-0")}>
													<RateBox
														error={errors.rates?.[index]?.message}
														held={pending}
														id={`${boxId}-${line.agentCode}`}
														labelledBy={`${boxId}-${line.agentCode}-name ${rateHeadId}`}
														registration={register(`rates.${index}`)}
													/>
												</TableCell>
											</TableRow>
										);
									})
								)}
							</TableBody>
						</Table>
						<p className="flex flex-wrap gap-x-2.5 px-5 text-caption text-muted-foreground">
							{captionParts(month).map((part, index) => (
								<Fragment key={part}>
									{index > 0 ? " " : null}
									<span>{part}</span>
								</Fragment>
							))}
						</p>
					</div>
				</SaveForm>
			)}

			{leavingTo === null ? null : (
				<LeaveDialog
					from={month.month}
					onConfirm={() => {
						setLeavingTo(null);
						onPickMonth(leavingTo);
					}}
					onDismiss={() => setLeavingTo(null)}
					returnTo={monthTrigger}
					to={leavingTo}
				/>
			)}
		</section>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3");

const matchLabel = (matches: number) =>
	matches === 1 ? "1 match" : `${matches} matches`;

/**
 * one agent's rate, in a box of the rate field's width with a `%` suffix. the label is the row's own
 * name cell, so this is `form/number-field.tsx`'s box without the label stack it draws above — and
 * the mode is decimal rather than numeric, because a statement's rate carries a fraction.
 */
function RateBox({
	id,
	labelledBy,
	registration,
	error,
	held,
}: {
	id: string;
	/** the row's name cell and the rate column's head, in that reading order */
	labelledBy: string;
	registration: UseFormRegisterReturn;
	error?: string;
	/** the picked month's read is still in flight, so what is on screen is a month on its way out */
	held: boolean;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="relative flex w-full max-w-(--rate-field-w) items-center">
				<Input
					{...registration}
					aria-describedby={error ? `${id}-error` : undefined}
					aria-disabled={held}
					aria-invalid={error ? true : undefined}
					aria-labelledby={labelledBy}
					autoComplete="off"
					className={cn("h-10 pr-11 pl-3", invalidControl)}
					id={id}
					inputMode="decimal"
					placeholder="Not entered"
					readOnly={held}
				/>
				<span
					aria-hidden="true"
					className="absolute right-3 text-note font-regular text-muted-foreground"
				>
					%
				</span>
			</div>
			{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
		</div>
	);
}

/** the months the route will read, newest first; the year is load-bearing — the list crosses one */
function MonthSelect({
	month,
	months,
	onPick,
	triggerRef,
}: {
	month: string;
	months: readonly string[];
	onPick: (month: string) => void;
	triggerRef: RefObject<HTMLButtonElement | null>;
}) {
	// a combobox takes no name from its contents, so the two spans have to be pointed at by hand
	const labelId = useId();
	const textId = useId();

	return (
		<Select onValueChange={onPick} value={month}>
			{/* the roles sit on the children: the vendored trigger's own text-sm would outlive them */}
			<SelectTrigger
				aria-labelledby={`${labelId} ${textId}`}
				className="pl-3"
				ref={triggerRef}
			>
				<span
					className="text-caption font-regular text-muted-foreground"
					id={labelId}
				>
					Month
				</span>
				{/*
				 * an open dropdown is placed against this node, so a trigger drawing its own text
				 * instead leaves the list unpositioned at the foot of the page, out of sight
				 */}
				<SelectValue className="text-note font-medium" id={textId}>
					{monthYearLabel(month)}
				</SelectValue>
			</SelectTrigger>
			<SelectContent>
				<SelectGroup>
					{months.map((pickable) => (
						<SelectItem key={pickable} value={pickable}>
							{monthYearLabel(pickable)}
						</SelectItem>
					))}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

/** the order the rows are read in: a to z by name, or the highest rate first */
function OrderSelect({
	order,
	onPick,
}: {
	order: PersistencyOrder;
	onPick: (order: PersistencyOrder) => void;
}) {
	const labelId = useId();
	const textId = useId();
	const current = PERSISTENCY_ORDERS.find((one) => one.value === order);

	return (
		<Select
			onValueChange={(value) => {
				const picked = PERSISTENCY_ORDERS.find((one) => one.value === value);
				if (picked) onPick(picked.value);
			}}
			value={order}
		>
			<SelectTrigger aria-labelledby={`${labelId} ${textId}`} className="pl-3">
				<span
					className="text-caption font-regular text-muted-foreground"
					id={labelId}
				>
					Sort
				</span>
				<SelectValue className="text-note font-medium" id={textId}>
					{current?.label}
				</SelectValue>
			</SelectTrigger>
			<SelectContent>
				<SelectGroup>
					{PERSISTENCY_ORDERS.map((one) => (
						<SelectItem key={one.value} value={one.value}>
							{one.label}
						</SelectItem>
					))}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

/** the edit is not written anywhere, so leaving the month is the one press that can lose it */
function LeaveDialog({
	from,
	to,
	onConfirm,
	onDismiss,
	returnTo,
}: {
	from: string;
	/** the month waiting to be opened */
	to: string;
	onConfirm: () => void;
	onDismiss: () => void;
	/** the month picker: it opened this, but as a pick, so radix holds no trigger to return to */
	returnTo: RefObject<HTMLButtonElement | null>;
}) {
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) onDismiss();
			}}
			open
		>
			<DialogContent
				className="gap-4.5 sm:max-w-(--dialog-w)"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					returnTo.current?.focus();
				}}
			>
				{/* the vendored content's own close sits top right; the heading keeps clear of it */}
				<DialogHeader className="pr-8">
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">
							Leave {monthYearLabel(from)} without saving?
						</span>
					</DialogTitle>
					<DialogDescription>
						<span className="text-subtle">
							Nothing has been written yet. The rates you typed are only on this
							screen, and {monthYearLabel(to)} opens with its own.
						</span>
					</DialogDescription>
				</DialogHeader>
				<DialogFooter className="flex-row justify-end pt-1">
					<DialogClose asChild>
						<Button
							className="h-10 border-input px-4.5"
							type="button"
							variant="outline"
						>
							Stay here
						</Button>
					</DialogClose>
					<DialogClose asChild>
						<Button
							className={cn("h-10 px-4.5", dangerSolid)}
							onClick={onConfirm}
							type="button"
							variant="destructive"
						>
							Discard and switch
						</Button>
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** a blank box is an agent pru's statement said nothing about, and stays blank on the way back in */
const seedRate = (line: PersistencyLine) =>
	line.rate === null ? "" : String(line.rate);

/**
 * only the lines whose rate differs from what the read handed down. a card of thirty agents where
 * one rate was typed sends one entry.
 */
function changedEntries(
	rates: CardValues["rates"],
	lines: PersistencyLine[],
): PersistencyInput[] {
	return rates.flatMap((rate, index) => {
		const line = lines[index];
		if (!line || rate === line.rate) return [];
		return [{ agentCode: line.agentCode, rate }];
	});
}

/**
 * the count is the read's, never the boxes': *N of M* answers how much of pru's statement is in,
 * which a rate typed but not saved is not part of. a month nobody has typed carries no edit clause;
 * the day of the last edit is drawn at the head of the screen, beside *Save rates*
 */
function captionParts({ entries, entered }: PersistencyMonth): string[] {
	const parts =
		entries.length === 0 ? [] : [`${entered} of ${entries.length} entered`];
	parts.push(FROM_PRU);
	return parts;
}
