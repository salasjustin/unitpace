import { PencilIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@/components/ui/empty";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type { PlanRow } from "@/plans/plans.server";
import type { AddPlanInput, SavePlanInput } from "@/plans/plans-inputs";
import {
	messageFrom,
	PLAN_TYPE_LABEL,
	PlanFormDialog,
	type PlanSeed,
} from "./plan-form-dialog";

export interface PlansTableProps {
	/** the whole catalogue in the order the read hands it down: active first, then retired */
	plans: PlanRow[];
	onAddPlan: (values: AddPlanInput) => Promise<void>;
	onSavePlan: (napCode: string, values: SavePlanInput) => Promise<void>;
	onRetirePlan: (napCode: string) => Promise<void>;
	onRestorePlan: (napCode: string) => Promise<void>;
	/** the product Update's *Add as plan* sent her here to deal with; a new one opens the dialog again */
	opening?: PlanSeed | null;
	/** the opening is finished with — the caller clears the search param it came in on */
	onOpeningHandled?: () => void;
	className?: string;
}

/** what the dialog is open on, and whether Update's handover is what opened it */
type Editing = { handover: boolean } & (
	| { mode: "add"; seed?: PlanSeed }
	| { mode: "edit"; plan: PlanRow }
);

/** the carrier's product codes against the names the unit uses (spec/product.md §Plans) */
export function PlansTable({
	plans,
	onAddPlan,
	onSavePlan,
	onRetirePlan,
	onRestorePlan,
	opening,
	onOpeningHandled,
	className,
}: PlansTableProps) {
	const [editing, setEditing] = useState<Editing | null>(null);
	useFocusReturn(editing !== null);
	const [refused, setRefused] = useState<{
		napCode: string;
		message: string;
	} | null>(null);

	// a handover is known by its code: she can walk back to Update and return with another, and the
	// caller clears the one it sent as soon as this screen reports being done with it
	const handedOver = opening?.napCode ?? null;
	// null, not `handedOver`: she arrives with the param already in the url, and that is an opening
	const [opened, setOpened] = useState<string | null>(null);
	if (opened !== handedOver) {
		setOpened(handedOver);
		// a null is the caller taking its own handover back; whatever is open stays open
		if (opening) setEditing(openingFor(opening, plans));
	}

	/** the one way out of the dialog: a handover is reported back once, however she left it */
	const close = () => {
		const finished = editing?.handover === true;
		setEditing(null);
		if (finished) onOpeningHandled?.();
	};

	// retiring and restoring report on the row, which is the only thing left on screen either way
	const claim = async (napCode: string, run: () => Promise<void>) => {
		setRefused(null);
		try {
			await run();
		} catch (error) {
			setRefused({
				napCode,
				message: messageFrom(error, "That didn't work. Try again."),
			});
		}
	};

	const retire = (napCode: string) => {
		close();
		void claim(napCode, () => onRetirePlan(napCode));
	};

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			{/* the drawn screens carry no page title; the sidebar names the screen */}
			<h1 className="sr-only">Plans</h1>

			{plans.length === 0 ? (
				<Empty>
					<EmptyHeader>
						<EmptyTitle>
							{/* the role sits on a child: the vendored title's cn would drop it */}
							<span className="text-h4">No plans yet</span>
						</EmptyTitle>
						<EmptyDescription>
							<span className="text-subtle">
								Plans arrive with your first import. You can add one by hand in
								the meantime.
							</span>
						</EmptyDescription>
					</EmptyHeader>
					<Button
						onClick={() => setEditing({ mode: "add", handover: false })}
						type="button"
					>
						<PlusIcon aria-hidden="true" data-icon="inline-start" />
						Add a plan
					</Button>
				</Empty>
			) : (
				<>
					<div className="flex flex-wrap items-center justify-end gap-4">
						<Button
							onClick={() => setEditing({ mode: "add", handover: false })}
							type="button"
						>
							<PlusIcon aria-hidden="true" data-icon="inline-start" />
							Add a plan
						</Button>
					</div>
					<div className="overflow-hidden rounded-md bg-card frame">
						<Table aria-label="Plans">
							<TableHeader className="bg-(--surface-muted) text-caption">
								<TableRow>
									<TableHead className={headCell}>Plan</TableHead>
									<TableHead className={headCell}>Product code</TableHead>
									<TableHead className={headCell}>Type</TableHead>
									<TableHead className={headCell}>Currency</TableHead>
									<TableHead className={headCell}>Status</TableHead>
									<TableHead className={headCell}>
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{plans.map((plan) => (
									<PlanTableRow
										key={plan.napCode}
										onEdit={() =>
											setEditing({ mode: "edit", plan, handover: false })
										}
										onRestore={() =>
											void claim(plan.napCode, () =>
												onRestorePlan(plan.napCode),
											)
										}
										plan={plan}
										refusal={
											refused?.napCode === plan.napCode ? refused.message : null
										}
									/>
								))}
							</TableBody>
						</Table>
					</div>
				</>
			)}

			{editing === null ? null : (
				<PlanFormDialog
					onOpenChange={(open) => {
						if (!open) close();
					}}
					// no Edit sits on a retired row, but a handover naming one opens its edit all the same
					onRetire={
						editing.mode === "edit" && editing.plan.retiredAt === null
							? () => retire(editing.plan.napCode)
							: undefined
					}
					onSave={
						editing.mode === "add"
							? onAddPlan
							: ({ napCode, ...values }) => onSavePlan(napCode, values)
					}
					open
					plan={editing.mode === "edit" ? editing.plan : null}
					seed={editing.mode === "add" ? editing.seed : undefined}
				/>
			)}
		</div>
	);
}

/**
 * a Save on Update adds every product code its import found, so by the time she follows *Add as
 * plan* here the code is usually already a row and she has come to name it. opening the add would
 * hand her the duplicate-code refusal for doing what the screen just told her to do
 */
function openingFor(opening: PlanSeed, plans: PlanRow[]): Editing {
	const held = plans.find((plan) => plan.napCode === opening.napCode);
	return held
		? { mode: "edit", plan: held, handover: true }
		: { mode: "add", seed: opening, handover: true };
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3");
const rowAction = cn(
	"inline-flex items-center gap-1.5 rounded-sm text-note font-medium text-foreground outline-none hover:text-(--slate-600) focus-visible:shadow-(--ring-focus)",
);
const chip = cn("rounded-pill px-(--space-9) py-(--space-3) text-tab");

function PlanTableRow({
	plan,
	refusal,
	onEdit,
	onRestore,
}: {
	plan: PlanRow;
	/** what the last retire or restore of this plan refused with, drawn at the action that ran it */
	refusal: string | null;
	onEdit: () => void;
	onRestore: () => void;
}) {
	const retired = plan.retiredAt !== null;
	const errorId = `plan-${plan.napCode}-error`;

	// the canvas dims a retired row's data to the muted ink; the chip and the action beside it carry the rest
	// a colour, not an opacity: the Restore and a refusal drawn at it stay full strength
	const ink = cn(retired && "text-muted-foreground");
	const secondaryInk = cn(
		retired ? "text-muted-foreground" : "text-(--slate-600)",
	);

	return (
		<TableRow>
			<TableCell className={cell}>
				<span className="flex flex-col">
					<span className={cn("text-ui", ink)}>{plan.fullName}</span>
					{plan.shortName === null ? null : (
						<span className="text-caption font-regular text-muted-foreground">
							{plan.shortName}
						</span>
					)}
				</span>
			</TableCell>
			<TableCell className={cn(cell, "font-mono text-note font-bold", ink)}>
				{plan.napCode}
			</TableCell>
			<TableCell className={cn(cell, "text-subtle", secondaryInk)}>
				{plan.type === null ? null : PLAN_TYPE_LABEL[plan.type]}
			</TableCell>
			<TableCell className={cn(cell, "text-subtle", secondaryInk)}>
				{plan.currency}
			</TableCell>
			<TableCell className={cell}>
				{retired ? (
					<span className={cn(chip, "bg-secondary text-(--slate-600)")}>
						Retired
					</span>
				) : (
					<span
						className={cn(
							chip,
							"bg-primary font-semibold text-primary-foreground",
						)}
					>
						Active
					</span>
				)}
			</TableCell>
			<TableCell className={cn(cell, "text-right")}>
				{/* the label carries the plan: a column of bare "Edit"s is unusable in a screen reader's list */}
				{retired ? (
					<button
						aria-describedby={refusal ? errorId : undefined}
						aria-label={`Restore ${plan.fullName}`}
						className={rowAction}
						onClick={onRestore}
						type="button"
					>
						<RotateCcwIcon
							aria-hidden="true"
							className="size-3.5 shrink-0 text-muted-foreground"
						/>
						Restore
					</button>
				) : (
					<button
						aria-describedby={refusal ? errorId : undefined}
						aria-label={`Edit ${plan.fullName}`}
						className={rowAction}
						onClick={onEdit}
						type="button"
					>
						<PencilIcon
							aria-hidden="true"
							className="size-3.5 shrink-0 text-muted-foreground"
						/>
						Edit
					</button>
				)}
				{refusal ? <FieldMessage id={errorId}>{refusal}</FieldMessage> : null}
			</TableCell>
		</TableRow>
	);
}
