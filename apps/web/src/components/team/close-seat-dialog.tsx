import { useId, useState } from "react";
import { dangerSolid } from "@/components/danger-press";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** `failed` is the dialog's own stand-in for a promise that rejected; the write never returns it */
type CloseRefusal = "not_found" | "forbidden" | "failed";

export type CloseOutcome = { ok: true } | { ok: false; reason: CloseRefusal };

const refusal: Record<CloseRefusal, string> = {
	not_found: "That seat is already closed.",
	forbidden: "Their role is above what your own seat can manage.",
	failed: "The seat didn't close. Try again.",
};

export interface CloseSeatButtonProps {
	/** named in the confirmation; absent, it says *This agent* */
	agentName?: string;
	/** resolves once the write has answered; the dialog closes on ok and words every refusal */
	onClose: () => Promise<CloseOutcome>;
}

export interface CloseSeatButtonLook {
	/** the card's full-width danger button, or a bare red-text press for a header row */
	look?: "button" | "text";
	/** on the press itself: where the caller places it */
	className?: string;
}

/** ending one agent's sign-in, behind the confirmation the press can't be walked back without */
export function CloseSeatButton({
	agentName,
	onClose,
	look = "button",
	className,
}: CloseSeatButtonProps & CloseSeatButtonLook) {
	const [open, setOpen] = useState(false);

	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger asChild>
				{look === "text" ? (
					<button
						className={cn(
							"h-7 shrink-0 rounded-md text-note font-medium text-destructive outline-none focus-visible:shadow-(--ring-focus)",
							className,
						)}
						type="button"
					>
						Close seat
					</button>
				) : (
					<Button
						className={cn("h-10 w-full px-4.5", className)}
						type="button"
						variant="destructive"
					>
						Close the seat
					</Button>
				)}
			</DialogTrigger>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				{/* mounted only while open, so a refusal read once is gone by the next opening */}
				<CloseSeatConfirm
					agentName={agentName}
					onClose={onClose}
					onClosed={() => setOpen(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

type Phase =
	| { kind: "idle" }
	| { kind: "closing" }
	| { kind: "refused"; message: string };

function CloseSeatConfirm({
	agentName,
	onClose,
	onClosed,
}: CloseSeatButtonProps & { onClosed: () => void }) {
	const [phase, setPhase] = useState<Phase>({ kind: "idle" });
	const errorId = useId();
	const closing = phase.kind === "closing";

	const confirm = async () => {
		if (closing) return;
		setPhase({ kind: "closing" });
		try {
			const outcome = await onClose();
			if (outcome.ok) {
				// the act reports itself by what it leaves: the route re-reads and the card says closed
				onClosed();
				return;
			}
			setPhase({ kind: "refused", message: refusal[outcome.reason] });
		} catch {
			setPhase({ kind: "refused", message: refusal.failed });
		}
	};

	return (
		<>
			<DialogHeader>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">Close the seat</span>
				</DialogTitle>
				<DialogDescription>
					<span className="text-note font-regular">
						{agentName ?? "This agent"} loses their sign-in the moment you close
						it.
					</span>
				</DialogDescription>
			</DialogHeader>
			<ul className="flex list-disc flex-col gap-1.5 pl-4.5 text-note font-regular text-muted-foreground">
				<li>They are signed out everywhere, right away.</li>
				<li>No screen here reopens a closed seat.</li>
			</ul>
			<DialogFooter className="flex-row justify-end pt-1">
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
					aria-busy={closing}
					aria-describedby={phase.kind === "refused" ? errorId : undefined}
					aria-disabled={closing}
					className={cn("h-10 px-4.5", dangerSolid)}
					onClick={confirm}
					type="button"
					variant="destructive"
				>
					{closing ? "Closing…" : "Close the seat"}
				</Button>
			</DialogFooter>
			{/* a refusal no field carries is drawn beside the press that earned it */}
			{phase.kind === "refused" ? (
				<FieldMessage id={errorId}>{phase.message}</FieldMessage>
			) : null}
		</>
	);
}
