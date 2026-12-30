import { XIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";
import {
	DateField,
	type Refusal,
	type RefusalAt,
	refusalOf,
	WithUmTick,
	type WriteOutcome,
} from "./client-form-fields";

/**
 * a press drawn as the line it acts on, the way the board draws both of them: 44px of target under
 * prose-sized text, and a resting affordance of its own, since touch has no hover to offer
 */
export const textPress = cn(
	"-mx-1.5 flex min-h-11 items-center self-start rounded-md px-1.5 text-left outline-none",
	"hover:bg-muted focus-visible:shadow-(--ring-focus)",
);

/** the write never answered at all, which is neither a refusal the agent caused nor a save */
const UNAVAILABLE = "unavailable";

/** the bottom sheet every write on a client's page is made in */
export function ClientSheetContent({ children }: { children: ReactNode }) {
	return (
		<BottomSheetContent aria-describedby={undefined}>
			{children}
		</BottomSheetContent>
	);
}

export function SheetHead({ title }: { title: string }) {
	return (
		<div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3">
			<SheetTitle>
				{/* the role sits on a child: the vendored title's cn would drop it */}
				<span className="font-display text-h4">{title}</span>
			</SheetTitle>
			<SheetClose asChild>
				<Button
					className="-mr-2.5 size-11"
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

/**
 * the refusal drawn at one control. mounted and never hidden: a region that appears already
 * holding its text is read by nobody
 */
export function RefusalSlot({
	at,
	refusal,
	id,
}: {
	at: RefusalAt;
	refusal: Refusal | null;
	id: string;
}) {
	return (
		<div className="empty:hidden" role="alert">
			{refusal?.at === at ? (
				<FieldMessage id={id}>{refusal.message}</FieldMessage>
			) : null}
		</div>
	);
}

export interface SheetFootProps {
	label: string;
	saving: boolean;
	/** the press is in flight, or there is nothing to save; taken and dropped rather than
	 * disabled, so the reason beside it stays reachable */
	held: boolean;
	refusal: Refusal | null;
	refusalId: string;
	/** a second press the sheet offers, drawn under the save */
	children?: ReactNode;
}

export function SheetFoot({
	label,
	saving,
	held,
	refusal,
	refusalId,
	children,
}: SheetFootProps) {
	return (
		<div className="flex shrink-0 flex-col gap-1.5 border-border border-t px-4 pt-3">
			<RefusalSlot at="press" id={refusalId} refusal={refusal} />
			<Button
				aria-busy={saving}
				aria-describedby={refusal?.at === "press" ? refusalId : undefined}
				aria-disabled={held}
				className="h-12 w-full rounded-lg aria-disabled:opacity-(--overlay-disabled)"
				type="submit"
			>
				<span className="text-button-lg font-semibold">
					{saving ? "Saving…" : label}
				</span>
			</Button>
			{children}
		</div>
	);
}

/** the answer a write gives, as a sheet reads it: a request that threw is a save that did not land */
export async function outcomeOf(
	write: () => Promise<WriteOutcome>,
): Promise<Refusal | null> {
	const outcome = await write().catch(() => null);
	if (outcome === null) return refusalOf(UNAVAILABLE);
	return outcome.ok ? null : refusalOf(outcome.reason);
}

export interface WhenAndWithProps {
	/** unique per sheet: the two controls and the slot below them hang off it */
	idBase: string;
	today: string;
	day: string;
	onDay: (date: string) => void;
	dayBox: RefObject<HTMLInputElement | null>;
	/** the um a presentation may credit; null leaves the tick off — no um, the um's own move, or
	 * a step that is not a presentation */
	um: HelperChoice | null;
	withUm: boolean;
	onWithUm: (checked: boolean) => void;
	umBox: RefObject<HTMLInputElement | null>;
	refusal: Refusal | null;
	refusalId: string;
}

/**
 * the day a step landed on and, on a presentation, whether the um was there, with the one slot
 * either of their refusals lands in beneath. one of the two at a time, so the wording never
 * appears twice
 */
export function WhenAndWith({
	idBase,
	today,
	day,
	onDay,
	dayBox,
	um,
	withUm,
	onWithUm,
	umBox,
	refusal,
	refusalId,
}: WhenAndWithProps) {
	return (
		<div className="flex flex-col gap-1.5">
			<DateField
				id={`${idBase}-date`}
				onChange={onDay}
				ref={dayBox}
				refusalId={refusal?.at === "date" ? refusalId : undefined}
				today={today}
				value={day}
			/>
			{um === null ? null : (
				<WithUmTick
					checked={withUm}
					id={`${idBase}-um`}
					onChange={onWithUm}
					ref={umBox}
					refusalId={refusal?.at === "um" ? refusalId : undefined}
					um={um}
				/>
			)}
			<RefusalSlot at="date" id={refusalId} refusal={refusal} />
			<RefusalSlot at="um" id={refusalId} refusal={refusal} />
		</div>
	);
}
