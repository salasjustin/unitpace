import { NetworkIcon, TableIcon } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { type ReactNode, useRef, useState } from "react";
import type {
	Bounds,
	DateSpan,
	PerformanceScope,
} from "@/carrier/performance.server";
import {
	type Draft,
	dayOf,
	pickDay,
	RangeButton,
	RangeCalendar,
} from "@/components/form/date-range-field";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { toggleVariants } from "@/components/ui/toggle";
import { useMdUp } from "@/lib/use-md-up";
import { cn } from "@/lib/utils";

export interface SegmentedOption<V extends string> {
	value: V;
	label: ReactNode;
	disabled?: boolean;
}

export interface SegmentedSwitchProps<V extends string> {
	/** the group's accessible name */
	label: string;
	options: readonly SegmentedOption<V>[];
	value: V;
	onChange: (value: V) => void;
	className?: string;
}

/** a segment's height, and a control set beside the switch at it */
export const segmentHeight = cn(
	"h-9 md:h-7.5",
	// drawn at 36 then 30 from md, hit at 44 either way: the rim reaches into the track padding
	"relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
);

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const item = cn(
	toggleVariants(),
	segmentHeight,
	"shrink-0 rounded-sm px-3 font-medium text-(--slate-600)",
	"data-[state=checked]:bg-card data-[state=checked]:font-semibold data-[state=checked]:text-foreground data-[state=checked]:shadow-(--ring-default)",
);

/** the one-of switch the screens share: the segments, Day · Week, Table · Tree */
export function SegmentedSwitch<V extends string>({
	label,
	options,
	value,
	onChange,
	className,
}: SegmentedSwitchProps<V>) {
	return (
		// a radio group, not toggles: radix selects on arrow keys, so selection follows focus
		<RadioGroup.Root
			aria-label={label}
			className={cn(
				"flex w-fit items-center gap-1 rounded-md bg-muted p-1",
				className,
			)}
			onValueChange={(checked) => {
				const chosen = options.find((option) => option.value === checked);
				if (chosen) onChange(chosen.value);
			}}
			value={value}
		>
			{options.map((option) => (
				<RadioGroup.Item
					className={item}
					disabled={option.disabled}
					key={option.value}
					value={option.value}
				>
					{/* the role sits on a child: on the item the vendored text-sm is emitted after it and wins */}
					<span className="inline-flex items-center gap-1 text-note">
						{option.label}
					</span>
				</RadioGroup.Item>
			))}
		</RadioGroup.Root>
	);
}

/** the periods both production screens switch between */
export const periodOptions = [
	{ value: "month", label: "Month to date" },
	{ value: "year", label: "Year to date" },
	{ value: "custom", label: "Custom" },
] as const satisfies readonly SegmentedOption<PerformanceScope>[];

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/** what the period switch reports: a scope, and on custom the days picked */
export type PeriodChoice =
	| { scope: "month" | "year" }
	/** manila yyyy-mm-dd, whole days, from <= to */
	| { scope: "custom"; from: string; to: string };

export interface PeriodSwitchProps {
	/** the scope in force */
	scope: PerformanceScope;
	/** the days in force; on custom, what the range button names and the picker opens on */
	period: DateSpan;
	/** the days a range may be picked from; null leaves Custom disabled */
	bounds: Bounds | null;
	onPeriodChange: (choice: PeriodChoice) => void;
	className?: string;
}

/**
 * Month to date · Year to date · Custom, and on custom a button naming the range. Custom only opens
 * the picker, on a press and never under a passing arrow: the scope in force stays checked until a
 * range is applied
 */
export function PeriodSwitch({
	scope,
	period,
	bounds,
	onPeriodChange,
	className,
}: PeriodSwitchProps) {
	const [picking, setPicking] = useState(false);
	// what focus goes back to on close: the Custom option or the range button that opened it. held as
	// the element pressed, not the active one: safari focuses no button on a click
	const opener = useRef<HTMLElement | null>(null);
	const anchor = useRef<HTMLDivElement>(null);
	const rangeButton = useRef<HTMLButtonElement>(null);
	// radix checks whatever option an arrow lands on; Custom opens on a press alone, so an arrow passes it
	const arrowing = useRef(false);
	const customOption = () =>
		anchor.current?.querySelector<HTMLElement>(
			'[role="radio"][value="custom"]',
		) ?? null;
	const openFromCustom = () => {
		opener.current = customOption();
		setPicking(true);
	};
	const showing = picking && bounds !== null;
	const options = periodOptions.map((option) =>
		option.value === "custom"
			? { ...option, disabled: bounds === null }
			: option,
	);

	return (
		<div className={cn("flex flex-wrap items-center gap-2", className)}>
			<Popover
				onOpenChange={(next) => {
					// only the range button's trigger opens through here
					if (next) opener.current = rangeButton.current;
					setPicking(next);
				}}
				open={showing}
			>
				<PopoverAnchor
					onKeyDown={(event) => {
						if (ARROW_KEYS.has(event.key)) arrowing.current = true;
						// a radio takes no Enter of its own
						else if (event.key === "Enter" && event.target === customOption())
							openFromCustom();
					}}
					onKeyUp={(event) => {
						if (ARROW_KEYS.has(event.key)) arrowing.current = false;
					}}
					ref={anchor}
				>
					<SegmentedSwitch
						label="Period"
						onChange={(next) => {
							if (next !== "custom") onPeriodChange({ scope: next });
							else if (!arrowing.current) openFromCustom();
						}}
						options={options}
						value={showing ? "custom" : scope}
					/>
				</PopoverAnchor>
				{scope === "custom" ? (
					<PopoverTrigger asChild>
						<RangeButton
							className={segmentHeight}
							range={period}
							ref={rangeButton}
							srPrefix="Change the range,"
						/>
					</PopoverTrigger>
				) : null}
				{bounds === null ? null : (
					<PopoverContent
						align="start"
						aria-label="Custom range"
						className="w-auto"
						onCloseAutoFocus={(event) => {
							event.preventDefault();
							opener.current?.focus();
						}}
						// the calendar focuses its own day instead of the first button in the popover
						onOpenAutoFocus={(event) => event.preventDefault()}
					>
						<RangePicker
							bounds={bounds}
							initial={
								scope === "custom"
									? { from: period.start, to: period.end }
									: null
							}
							onApply={(from, to) => {
								setPicking(false);
								onPeriodChange({ scope: "custom", from, to });
							}}
							onCancel={() => setPicking(false)}
						/>
					</PopoverContent>
				)}
			</Popover>
		</div>
	);
}

/** the popover's body; mounted on each open, so a cancelled pick never carries into the next */
function RangePicker({
	bounds,
	initial,
	onApply,
	onCancel,
}: {
	bounds: Bounds;
	/** the custom range in force, which the picker opens on; null opens on the latest month */
	initial: Draft | null;
	onApply: (from: string, to: string) => void;
	onCancel: () => void;
}) {
	const [draft, setDraft] = useState<Draft | null>(initial);
	// two months from md, one on the phone
	const wide = useMdUp();

	return (
		<>
			<RangeCalendar
				autoFocus
				defaultMonth={initial?.from ?? bounds.latest}
				disabled={[
					{ before: dayOf(bounds.earliest) },
					{ after: dayOf(bounds.latest) },
				]}
				draft={draft}
				endMonth={bounds.latest}
				months={wide ? 2 : 1}
				onPick={(day) => setDraft((prior) => pickDay(prior, day))}
				startMonth={bounds.earliest}
			/>
			<div className="flex justify-end gap-2">
				<Button onClick={onCancel} type="button" variant="ghost">
					<span className="text-note">Cancel</span>
				</Button>
				<Button
					disabled={draft === null || draft.to === null}
					onClick={() => {
						if (draft !== null && draft.to !== null)
							onApply(draft.from, draft.to);
					}}
					type="button"
				>
					<span className="text-note">Apply</span>
				</Button>
			</div>
		</>
	);
}

export type Layout = "table" | "tree";

const layoutOptions = [
	{
		value: "table",
		label: (
			<>
				<TableIcon aria-hidden="true" data-icon="inline-start" />
				Table
			</>
		),
	},
	{
		value: "tree",
		label: (
			<>
				<NetworkIcon aria-hidden="true" data-icon="inline-start" />
				Tree
			</>
		),
	},
] as const satisfies readonly SegmentedOption<Layout>[];

/** Table · Tree: the same rows read as a list or as the genealogy */
export function LayoutSwitch({
	value,
	onChange,
	className,
}: {
	value: Layout;
	onChange: (value: Layout) => void;
	className?: string;
}) {
	return (
		<SegmentedSwitch
			className={className}
			label="How to show them"
			onChange={onChange}
			options={layoutOptions}
			value={value}
		/>
	);
}
