import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * the frame the four table-carrying dialogs share. the sheet is capped at the viewport and only
 * its middle band scrolls, so a twenty-four row list keeps its heading and its way out on screen.
 * the vendored content pads itself; here each band pads its own, which is what lets the band's
 * rules run the full width of the sheet.
 */
export function ListDialog({
	open,
	onOpenChange,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="flex max-h-(--dialog-max-h) flex-col gap-0 p-0 sm:max-w-(--dialog-w-wide)">
				{children}
			</DialogContent>
		</Dialog>
	);
}

/** the vendored content's own close sits top right; the heading keeps clear of it */
export const listHeader = cn("flex-none gap-1.5 px-6 pt-6 pr-12 pb-4.5");

/** the one band that moves */
export function ListScroll({ children }: { children: ReactNode }) {
	return (
		<div className="min-h-0 flex-1 overflow-y-auto border-y">{children}</div>
	);
}

/** the foot that stays put: where the rows were read from, and the way out */
export function ListFooter({ note }: { note?: string }) {
	return (
		<DialogFooter className="flex-none flex-row flex-wrap items-center justify-between gap-2 px-6 pt-4.5 pb-6 sm:justify-between">
			<span className="text-note text-muted-foreground">{note ?? ""}</span>
			<DialogClose asChild>
				<Button
					className="h-10 border-input px-4.5"
					type="button"
					variant="outline"
				>
					Close
				</Button>
			</DialogClose>
		</DialogFooter>
	);
}

/** the cells all four tables keep, at one rhythm */
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
export const listHeadCell = cn("px-5 text-muted-foreground");
export const listCell = cn("px-5 py-3 text-ui font-regular");
export const listCodeCell = cn(listCell, "font-mono");
