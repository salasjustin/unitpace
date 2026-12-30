import { useId, useState } from "react";
import { toast } from "sonner";
import type * as z from "zod";
import type {
	AddTypedOccupationResult,
	FoldTypedOccupationResult,
	LeaveTypedOccupationResult,
	OccupationSweep,
	TypedOccupation,
} from "@/activity/occupation-sweep.server";
import type {
	addTypedOccupationInput,
	foldTypedOccupationInput,
	leaveTypedOccupationInput,
} from "@/activity/occupation-sweep-inputs";
import { dangerGhost } from "@/components/danger-press";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useFocusReturn } from "@/components/use-focus-return";
import { useRemovedRowFocus } from "@/components/use-removed-row-focus";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";
import {
	clientCount,
	type SweepRefusal,
	sweepWording,
} from "./occupation-sweep-refusals";

/** each answer's payload, as its own validator spells it */
export type OccupationAdd = z.infer<typeof addTypedOccupationInput>;
export type OccupationFold = z.infer<typeof foldTypedOccupationInput>;
export type OccupationLeave = z.infer<typeof leaveTypedOccupationInput>;

/** the three writes a row offers; each answers with its outcome rather than throwing */
export interface OccupationSweepActions {
	onAdd: (values: OccupationAdd) => Promise<AddTypedOccupationResult>;
	onFold: (values: OccupationFold) => Promise<FoldTypedOccupationResult>;
	onLeave: (values: OccupationLeave) => Promise<LeaveTypedOccupationResult>;
}

export interface OccupationSweepScreenProps extends OccupationSweepActions {
	/** the read as it arrives: most clients first, and nothing here re-sorts it */
	sweep: OccupationSweep;
	className?: string;
}

const PRESS_FAILED = "That didn’t save. Try again.";

/**
 * what agents typed under *Other*, one row per word however it was capitalised (ticket t12). every
 * answer that lands takes its row out of the read, so a press that went through reports in a toast
 * and only a refused one has a control left to report at
 */
export function OccupationSweepScreen({
	sweep,
	onAdd,
	onFold,
	onLeave,
	className,
}: OccupationSweepScreenProps) {
	const titleId = useId();
	const { listRef, headingRef, onRowFocus } = useRemovedRowFocus(
		sweep.typed.map((row) => row.value),
	);
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<h1 className="sr-only">Custom data</h1>

			<section className="flex flex-col gap-2">
				<h2
					className="font-display text-h4"
					id={titleId}
					ref={headingRef}
					tabIndex={-1}
				>
					Occupations
				</h2>
				{sweep.typed.length === 0 ? (
					<Empty className="rounded-md bg-card shadow-(--ring-default)">
						<EmptyHeader>
							<EmptyTitle>
								{/* the role sits on a child: the vendored title's cn would drop it */}
								<span className="text-h4">Nothing typed under Other</span>
							</EmptyTitle>
						</EmptyHeader>
					</Empty>
				) : (
					<div className="overflow-hidden rounded-md bg-card frame">
						<ul aria-labelledby={titleId} ref={listRef}>
							{sweep.typed.map((row) => (
								<TypedRow
									key={row.value}
									list={sweep.list}
									onAdd={onAdd}
									onFold={onFold}
									onLeave={onLeave}
									onFocus={() => onRowFocus(row.value)}
									row={row}
								/>
							))}
						</ul>
					</div>
				)}
			</section>
		</div>
	);
}

/** whichever of the two answers is open over this row; each opens on the row that raised it */
type Opened = "fold" | "leave";

/**
 * one typed word: what it is, who carries it, and the three answers. the count says *clients* in
 * the cell itself, because the column heads the board draws are gone at phone width and a bare
 * figure beside a word names nothing there
 */
function TypedRow({
	row,
	list,
	onAdd,
	onFold,
	onLeave,
	onFocus,
}: {
	row: TypedOccupation;
	list: OccupationSweep["list"];
	onFocus: () => void;
} & OccupationSweepActions) {
	const refusalId = useId();
	const [adding, setAdding] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const [opened, setOpened] = useState<Opened | null>(null);
	const close = () => setOpened(null);
	useFocusReturn(opened !== null);

	const add = async () => {
		if (adding) return;
		setAdding(true);
		setRefusal(null);
		try {
			const result = await onAdd({ value: row.value });
			if (result.ok) {
				// the row leaves the re-read, so the count it moved has no control left to sit beside
				toast.success(
					`${clientCount(result.movedClientCount)} now carry “${row.value}”.`,
				);
				return;
			}
			setRefusal(sweepWording(result));
		} catch {
			setRefusal(PRESS_FAILED);
		} finally {
			setAdding(false);
		}
	};

	return (
		<li
			className={cn(
				rowGrid,
				"min-h-16 items-start py-3.5 not-last:shadow-(--divider-bottom)",
			)}
			onFocus={onFocus}
		>
			<span className={cn(pressLine, "min-w-0 break-words text-row-title")}>
				{row.value}
			</span>
			<span className={cn(pressLine, "whitespace-nowrap text-ui")}>
				{clientCount(row.clientCount)}
			</span>

			<span className="flex min-w-0 flex-col gap-1.5">
				<span className="flex flex-wrap items-center gap-1">
					<Button
						aria-busy={adding}
						aria-describedby={refusal ? refusalId : undefined}
						aria-disabled={adding}
						aria-label={`${adding ? "Adding…" : "Add as option"}: ${row.value}`}
						className={cn(
							rowPress,
							"aria-disabled:opacity-(--overlay-disabled)",
						)}
						onClick={() => void add()}
						type="button"
					>
						{adding ? "Adding…" : "Add as option"}
					</Button>
					<Button
						aria-label={`Merge into…: ${row.value}`}
						className={cn(rowPress, "border-input")}
						onClick={() => setOpened("fold")}
						type="button"
						variant="outline"
					>
						Merge into…
					</Button>
					<Button
						aria-label={`Keep as typed: ${row.value}`}
						className={cn(rowPress, dangerGhost)}
						onClick={() => setOpened("leave")}
						type="button"
						variant="destructive"
					>
						Keep as typed
					</Button>
				</span>
				{refusal === null ? null : (
					<FieldMessage id={refusalId}>{refusal}</FieldMessage>
				)}
			</span>

			{opened === "fold" ? (
				<FoldDialog
					list={list}
					onFold={onFold}
					onOpenChange={close}
					row={row}
				/>
			) : null}

			{opened === "leave" ? (
				<ConfirmDialog
					confirmingLabel="Keeping…"
					confirmLabel="Keep as typed"
					description="It won’t come back to this sweep."
					onAct={async () => {
						const result = await onLeave({ value: row.value });
						return result.ok ? null : sweepWording(result);
					}}
					onOpenChange={close}
					title={`Keep “${row.value}” as typed?`}
				/>
			) : null}
		</li>
	);
}

/**
 * where a typed word goes: the unit's list as the picker offers it. a destination that has gone
 * since the picker was filled is the picker's own refusal, so it is drawn at the picker — every
 * other reason names no control here and lands beside the press
 */
type FoldPhase =
	| { kind: "idle" }
	| { kind: "folding" }
	| { kind: "picker"; message: string }
	| { kind: "press"; message: string };

function FoldDialog({
	row,
	list,
	onFold,
	onOpenChange,
}: {
	row: TypedOccupation;
	list: OccupationSweep["list"];
	onFold: OccupationSweepActions["onFold"];
	onOpenChange: (open: boolean) => void;
}) {
	const pickerId = useId();
	const pickerErrorId = useId();
	const pressErrorId = useId();
	const [intoId, setIntoId] = useState("");
	const [phase, setPhase] = useState<FoldPhase>({ kind: "idle" });
	const folding = phase.kind === "folding";
	// the picker offers this list and nothing else, so the chosen row is the destination itself
	const into = list.find((each) => each.id === intoId);
	const held = folding || into === undefined;

	const refuse = (refusal: SweepRefusal) =>
		setPhase({
			kind: refusal.reason === "unknown_occupation" ? "picker" : "press",
			message: sweepWording(refusal),
		});

	const fold = async () => {
		if (folding || into === undefined) return;
		setPhase({ kind: "folding" });
		try {
			const result = await onFold({ value: row.value, intoId: into.id });
			if (result.ok) {
				// the dialog and the row both go with the re-read, so the move reports in a toast
				toast.success(
					`${clientCount(result.movedClientCount)} now carry “${into.name}”.`,
				);
				onOpenChange(false);
				return;
			}
			refuse(result);
		} catch {
			setPhase({ kind: "press", message: PRESS_FAILED });
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				// radix wires a description itself, and warns on none unless told there is none
				aria-describedby={undefined}
				className="gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Merge “{row.value}” into…</span>
					</DialogTitle>
				</DialogHeader>

				<Field className="gap-1.5">
					<FieldLabel htmlFor={pickerId}>Where those clients go</FieldLabel>
					<Select
						onValueChange={(chosen) => {
							setIntoId(chosen);
							// the picker's refusal was about the choice it held, so the next one clears it
							if (phase.kind === "picker") setPhase({ kind: "idle" });
						}}
						value={intoId}
					>
						<SelectTrigger
							aria-describedby={
								phase.kind === "picker" ? pickerErrorId : undefined
							}
							aria-invalid={phase.kind === "picker" ? true : undefined}
							className="w-full px-3 data-[size=default]:h-10 data-placeholder:text-(--text-placeholder)"
							id={pickerId}
						>
							<SelectValue placeholder="Choose an occupation" />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{list.map((choice) => (
									<SelectItem key={choice.id} value={choice.id}>
										{choice.name}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
					{phase.kind === "picker" ? (
						<FieldMessage id={pickerErrorId}>{phase.message}</FieldMessage>
					) : null}
				</Field>

				<DialogFooter className="flex-row items-center justify-end pt-1">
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
						aria-busy={folding}
						aria-describedby={phase.kind === "press" ? pressErrorId : undefined}
						aria-disabled={held}
						className="h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)"
						onClick={() => void fold()}
						type="button"
					>
						{folding ? "Merging…" : "Merge"}
					</Button>
				</DialogFooter>

				{phase.kind === "press" ? (
					<FieldMessage id={pressErrorId}>{phase.message}</FieldMessage>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

// the word, who carries it and the three presses: three columns from 768 up, a line each on a
// phone. through cn so the conformance gate sees these class names; a bare string const is
// invisible to it
const rowGrid = cn(
	"grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 px-5 md:grid-cols-[minmax(0,1fr)_auto_auto]",
);

// 44px on a finger, the desktop control height on a mouse
const rowPress = cn("h-11 px-3 pointer-fine:h-9");

// a text cell as tall as a press, so its line centres on the buttons beside it; heights follow
// rowPress. a word that wraps grows past it and sits top-aligned with the row. phones stack the
// cells, so there it stays text height
const pressLine = cn(
	"md:flex md:min-h-11 md:items-center md:pointer-fine:min-h-9",
);
