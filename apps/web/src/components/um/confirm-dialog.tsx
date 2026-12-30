import { useId, useRef, useState } from "react";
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
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface ConfirmDialogProps {
	title: string;
	/** what the press will cost; null where it costs nothing worth saying */
	description: string | null;
	confirmLabel: string;
	confirmingLabel: string;
	/** the press that walks away; `Cancel` unless the act wants its own words */
	cancelLabel?: string;
	/** what the press does, one bullet each, under the description */
	points?: string[];
	/** the act; resolves to a refusal to draw beside the press, or null once it is done */
	onAct: () => Promise<string | null>;
	/** `plain` where the press loses nothing it cannot rebuild, so it must not read as a deletion */
	tone?: "destructive" | "plain";
	onOpenChange: (open: boolean) => void;
	/**
	 * where focus goes once the act is done, in place of the press that opened the dialog: for an act
	 * that takes that press away with it. a walk-away still hands focus back to the press
	 */
	focusAfterDone?: () => void;
}

type Phase =
	| { kind: "idle" }
	| { kind: "acting" }
	| { kind: "refused"; message: string };

export const SAVE_FAILED = "That didn’t save. Try again.";

/**
 * a press behind a second one — destructive unless told plain — open while mounted. the act reports itself by the state
 * it leaves: the dialog closes on done and the caller's re-read shows the change
 */
export function ConfirmDialog({
	title,
	description,
	confirmLabel,
	confirmingLabel,
	cancelLabel = "Cancel",
	points = [],
	onAct,
	onOpenChange,
	tone = "destructive",
	focusAfterDone,
}: ConfirmDialogProps) {
	const [phase, setPhase] = useState<Phase>({ kind: "idle" });
	// read by the close's focus handler, which runs after this unmounts: no render will carry it there
	const done = useRef(false);
	const errorId = useId();
	const acting = phase.kind === "acting";

	const act = async () => {
		if (acting) return;
		setPhase({ kind: "acting" });
		try {
			const refusal = await onAct();
			if (refusal === null) {
				done.current = true;
				onOpenChange(false);
				return;
			}
			setPhase({ kind: "refused", message: refusal });
		} catch {
			setPhase({ kind: "refused", message: SAVE_FAILED });
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				// radix wires a description itself, and warns on none unless told there is none
				{...(description === null ? { "aria-describedby": undefined } : {})}
				className="gap-4.5 sm:max-w-(--dialog-w)"
				onCloseAutoFocus={(event) => {
					if (!done.current || !focusAfterDone) return;
					event.preventDefault();
					focusAfterDone();
				}}
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">{title}</span>
					</DialogTitle>
					{description === null ? null : (
						<DialogDescription>
							<span className="text-subtle text-(--slate-600)">
								{description}
							</span>
						</DialogDescription>
					)}
				</DialogHeader>
				{points.length === 0 ? null : (
					<ul className="flex list-disc flex-col gap-1.5 pl-4.5 text-note font-regular text-muted-foreground">
						{points.map((point) => (
							<li key={point}>{point}</li>
						))}
					</ul>
				)}
				<DialogFooter className="flex-row justify-end pt-1">
					{/* focus opens on the way out, not on the press that commits */}
					<DialogClose asChild>
						<Button
							className="h-10 border-input px-4.5"
							type="button"
							variant="outline"
						>
							{cancelLabel}
						</Button>
					</DialogClose>
					<Button
						aria-busy={acting}
						aria-describedby={phase.kind === "refused" ? errorId : undefined}
						aria-disabled={acting}
						// the canvas draws this press solid; the vendored variant is a tint
						className={cn("h-10 px-4.5", tone === "destructive" && dangerSolid)}
						onClick={act}
						type="button"
						variant={tone === "destructive" ? "destructive" : "default"}
					>
						{acting ? confirmingLabel : confirmLabel}
					</Button>
				</DialogFooter>
				{/* a refusal no field carries is drawn beside the press that earned it */}
				{phase.kind === "refused" ? (
					<FieldMessage id={errorId}>{phase.message}</FieldMessage>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
