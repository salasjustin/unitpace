import { format, parse } from "date-fns";
import { CalendarIcon } from "lucide-react";
import {
	type ComponentProps,
	type ReactNode,
	type Ref,
	useId,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import type { Matcher } from "react-day-picker";
import { longDayLabel } from "@/components/agent/format";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { dayRangeLabel } from "@/components/import/format";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldTitle,
} from "@/components/ui/field";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useMdUp } from "@/lib/use-md-up";
import { cn } from "@/lib/utils";

const YMD = "yyyy-MM-dd";
// parsed in local time: new Date("yyyy-mm-dd") reads utc and lands a day early west of greenwich
export const dayOf = (date: string) => parse(date, YMD, new Date());
const dateOf = (day: Date) => format(day, YMD);

/** a range being picked: the first end pressed, then both in order. yyyy-mm-dd */
export type Draft = { from: string; to: string | null };

/**
 * the one rule every range picker follows: a press after a whole range starts a new one, the
 * second press ends it, the earlier day becomes the start, and one day pressed twice is a one-day range
 */
export function pickDay(draft: Draft | null, day: string): Draft {
	if (draft === null || draft.to !== null) return { from: day, to: null };
	return day < draft.from
		? { from: day, to: draft.from }
		: { from: draft.from, to: day };
}

/** the running line over the calendar, then the calendar; the pick is read off the pressed day */
export function RangeCalendar({
	draft,
	onPick,
	months,
	disabled,
	defaultMonth,
	startMonth,
	endMonth,
	autoFocus = false,
}: {
	draft: Draft | null;
	onPick: (day: string) => void;
	months: 1 | 2;
	disabled?: Matcher | Matcher[];
	/** yyyy-mm-dd; the month the calendar opens on, today's when absent */
	defaultMonth?: string;
	startMonth?: string;
	endMonth?: string;
	autoFocus?: boolean;
}) {
	return (
		<>
			<p aria-live="polite" className="text-note text-(--slate-600)">
				{draft === null
					? "Pick the first day"
					: draft.to === null
						? `From ${longDayLabel(draft.from)}. Pick the last day`
						: dayRangeLabel(draft.from, draft.to)}
			</p>
			<Calendar
				autoFocus={autoFocus}
				// the vendored root's cn lets this w-full win over its w-fit
				className="w-full bg-card p-0"
				defaultMonth={defaultMonth ? dayOf(defaultMonth) : undefined}
				disabled={disabled}
				endMonth={endMonth ? dayOf(endMonth) : undefined}
				mode="range"
				numberOfMonths={months}
				// the ordering and the one-day range are pickDay's, so day-picker's own reading is ignored
				onSelect={(_, day) => onPick(dateOf(day))}
				selected={
					draft === null
						? undefined
						: {
								from: dayOf(draft.from),
								to: draft.to === null ? undefined : dayOf(draft.to),
							}
				}
				// a next month's day in the grid reads as a second selection
				showOutsideDays={false}
				startMonth={startMonth ? dayOf(startMonth) : undefined}
			/>
		</>
	);
}

/** the outline press naming a range, or asking for one */
export function RangeButton({
	range,
	srPrefix,
	valueId,
	className,
	...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
	/** yyyy-mm-dd; null draws the placeholder */
	range: { start: string; end: string } | null;
	/** said ahead of the range, to a screen reader only */
	srPrefix?: string;
	/** the id of the words, for a label that names the press with them */
	valueId?: string;
}) {
	return (
		<Button className={className} type="button" variant="outline" {...props}>
			<CalendarIcon aria-hidden="true" data-icon="inline-start" />
			{/* the role sits on a child: the vendored button's text-sm wins on the button itself */}
			<span
				className={cn(
					"text-note font-regular",
					range === null && "text-muted-foreground",
				)}
				id={valueId}
			>
				{srPrefix ? (
					<>
						<span className="sr-only">{srPrefix}</span>{" "}
					</>
				) : null}
				{range === null ? "Pick dates" : dayRangeLabel(range.start, range.end)}
			</span>
		</Button>
	);
}

/** yyyy-mm-dd both ends, or "" while unset */
export interface DateRangeValue {
	start: string;
	end: string;
}

export interface DateRangeFieldProps {
	value: DateRangeValue;
	/**
	 * a whole range once both ends are picked. inline, a first press also lands, as a start with
	 * no end, so a submit mid-pick is refused rather than sending the range it replaced
	 */
	onChange: (value: DateRangeValue) => void;
	/**
	 * `popover` opens the calendar off a field-like press; `inline` draws it in the flow, for a field
	 * already inside a dialog, sheet or popover
	 */
	mode: "popover" | "inline";
	/** the start is fixed: every press moves the end, and no day before the start can be pressed */
	lockStart?: boolean;
	error?: string;
	/** a line under the field, pointed at by the control */
	description?: ReactNode;
	label?: string;
	/** what a failed submit focuses: the press, or inline the calendar's current day */
	ref?: Ref<{ focus: () => void }>;
	className?: string;
}

/** one end's controller, as react-hook-form's `useController` hands its `field` over */
interface RangeEnd {
	value: string;
	onChange: (value: string) => void;
	ref: (instance: { focus: () => void } | null) => void;
}

/**
 * a form's startDate and endDate as one field's props. `onEdit` stands in for the form's own change
 * event, which a calendar press never fires
 */
export function rangeControl(
	start: RangeEnd,
	end: RangeEnd,
	onEdit: () => void,
): Pick<DateRangeFieldProps, "value" | "onChange" | "ref"> {
	return {
		value: { start: start.value, end: end.value },
		onChange: (next) => {
			start.onChange(next.start);
			end.onChange(next.end);
			onEdit();
		},
		// either end refused puts focus on the one field
		ref: (node) => {
			start.ref(node);
			end.ref(node);
		},
	};
}

/** a challenge's dates as one field: one label, one refusal under it, both ends picked on one calendar */
export function DateRangeField({
	value,
	onChange,
	mode,
	lockStart = false,
	error,
	description,
	label = "Dates",
	ref,
	className,
}: DateRangeFieldProps) {
	const ids = useId();
	const labelId = `${ids}-label`;
	const errorId = `${ids}-error`;
	const helpId = `${ids}-help`;
	// popover only: the first end pressed, held here until the second; closing the popover drops it
	// and the trigger keeps showing the stored range
	const [pending, setPending] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	const wide = useMdUp();
	const box = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);

	useImperativeHandle(ref, () => ({
		focus: () => {
			if (mode === "popover") return trigger.current?.focus();
			// day-picker keeps one day in the tab order
			box.current
				?.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]')
				?.focus();
		},
	}));

	const whole = value.start !== "" && value.end !== "";
	const half = value.start !== "" && value.end === "";
	const draft: Draft | null =
		pending !== null
			? { from: pending, to: null }
			: whole
				? { from: value.start, to: value.end }
				: half
					? { from: value.start, to: null }
					: null;
	// a half range reaches the form only inline, and its one refusal is the missing end
	const shownError = error && half ? "Pick the last day" : error;

	const pick = (day: string) => {
		const next = lockStart
			? { from: value.start, to: day }
			: pickDay(draft, day);
		if (next.to === null) {
			if (mode === "inline") onChange({ start: next.from, end: "" });
			else setPending(next.from);
			return;
		}
		setPending(null);
		setOpen(false);
		onChange({ start: next.from, end: next.to });
	};

	const describedBy =
		[shownError && errorId, description && helpId].filter(Boolean).join(" ") ||
		undefined;
	const calendar = (autoFocus: boolean, months: 1 | 2) => (
		<RangeCalendar
			autoFocus={autoFocus}
			defaultMonth={whole ? value.start : undefined}
			disabled={lockStart ? { before: dayOf(value.start) } : undefined}
			draft={draft}
			months={months}
			onPick={pick}
		/>
	);
	const under = (
		<>
			{shownError ? (
				<FieldMessage id={errorId}>{shownError}</FieldMessage>
			) : null}
			{description ? (
				<FieldDescription id={helpId}>
					{/* the role sits on a child: the vendored description's cn would drop it */}
					<span className="text-caption font-regular">{description}</span>
				</FieldDescription>
			) : null}
		</>
	);

	if (mode === "inline")
		return (
			<Field
				aria-describedby={describedBy}
				aria-labelledby={labelId}
				className={cn("gap-1.5", className)}
				data-invalid={shownError ? true : undefined}
				role="group"
			>
				<FieldTitle id={labelId}>{label}</FieldTitle>
				<div
					className={cn(
						"flex flex-col gap-3 rounded-md p-3",
						shownError ? "shadow-(--ring-invalid)" : "shadow-(--ring-default)",
					)}
					ref={box}
				>
					{calendar(false, 1)}
				</div>
				{under}
			</Field>
		);

	const valueId = `${ids}-value`;
	return (
		<Field
			className={cn("gap-1.5", className)}
			data-invalid={error ? true : undefined}
		>
			<FieldLabel htmlFor={`${ids}-press`} id={labelId}>
				{label}
			</FieldLabel>
			<Popover
				onOpenChange={(next) => {
					setOpen(next);
					if (!next) setPending(null);
				}}
				open={open}
			>
				<PopoverTrigger asChild>
					<RangeButton
						aria-describedby={describedBy}
						aria-invalid={error ? true : undefined}
						aria-labelledby={`${labelId} ${valueId}`}
						className={cn(
							"h-10 w-full justify-start border-input px-3 has-data-[icon=inline-start]:pl-3",
							invalidControl,
						)}
						id={`${ids}-press`}
						range={whole ? value : null}
						ref={trigger}
						valueId={valueId}
					/>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					aria-labelledby={labelId}
					className="w-auto"
					// the calendar focuses its own day instead of the first button in the popover
					onOpenAutoFocus={(event) => event.preventDefault()}
				>
					{calendar(true, wide ? 2 : 1)}
				</PopoverContent>
			</Popover>
			{under}
		</Field>
	);
}
