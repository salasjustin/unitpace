import type { ComponentProps } from "react";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface BottomSheetContentProps
	extends Omit<
		ComponentProps<typeof SheetContent>,
		"side" | "showCloseButton" | "className"
	> {
	/** a short viewport drops the grab bar and some of the foot, so the room goes to the content */
	compactWhenShort?: boolean;
}

/**
 * a bottom sheet on a phone, a centred modal from md up: one radix dialog restyled at the
 * breakpoint, so nothing remounts when the window crosses it. the sheet brings no close control;
 * every caller draws its own in its head
 */
export function BottomSheetContent({
	compactWhenShort = false,
	children,
	...props
}: BottomSheetContentProps) {
	return (
		<SheetContent
			{...props}
			className={cn(
				// side=bottom is inset-x-0: past a phone the content would stretch the whole window,
				// so it is capped and centred
				"mx-auto max-h-(--dialog-max-h) max-w-(--dialog-w) gap-2 rounded-t-(--radius-sheet) pt-2 pb-8",
				compactWhenShort && "short:pb-5",
				// the vendored side=bottom rules carry an attribute selector, so the ones they set
				// need important to lose. pt-5 keeps the head where the hidden grab bar left it
				"md:top-1/2 md:bottom-auto! md:-translate-y-1/2 md:rounded-(--radius-md) md:border md:pt-5",
				"md:slide-in-from-bottom-0! md:slide-out-to-bottom-0! md:data-open:zoom-in-95 md:data-closed:zoom-out-95",
			)}
			showCloseButton={false}
			side="bottom"
		>
			<span
				aria-hidden="true"
				className={cn(
					"mx-auto h-1 w-9 shrink-0 rounded-(--radius-4) bg-(--border-strong) md:hidden",
					compactWhenShort && "short:hidden",
				)}
			/>
			{children}
		</SheetContent>
	);
}
