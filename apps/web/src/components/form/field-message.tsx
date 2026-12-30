import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * the refusal under one field; the control points at `id` with aria-describedby. text only, flush
 * with the input's left edge (design-system.md §Error messages)
 */
export function FieldMessage({
	id,
	children,
}: {
	id: string;
	children: ReactNode;
}) {
	return (
		<p id={id} className="text-note font-medium text-destructive">
			{children}
		</p>
	);
}

/** inputs mark a refusal with the canvas's 2px red ring */
export const invalidControl = cn("aria-invalid:shadow-(--ring-invalid)");
