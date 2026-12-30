import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface FilteredControlProps {
	/** the screen's agent filter; none leaves the control exactly as it was */
	filter?: ReactNode;
	/** the toolbar control the filter sits beside: a period switch, a month stepper, a press */
	children: ReactNode;
	/** the toolbar row's own gaps and alignment, so the filter keeps each screen's spacing */
	className?: string;
}

/** a toolbar control with the agent filter ahead of it; on a phone the filter takes its own line above */
export function FilteredControl({
	filter,
	children,
	className,
}: FilteredControlProps) {
	if (filter == null) return children;
	return (
		<div className={cn("flex flex-wrap items-center max-sm:w-full", className)}>
			<div className="min-w-0 max-sm:basis-full">{filter}</div>
			{children}
		</div>
	);
}
