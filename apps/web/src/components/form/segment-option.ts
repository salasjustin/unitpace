import { cn } from "@/lib/utils";

/**
 * one press in a segmented ToggleGroup (`h-10 w-full bg-muted p-1`, spacing 1): the chosen one
 * lifts onto the card, the rest stay muted
 */
export const segmentOption = cn(
	"h-8 flex-1 rounded-(--radius-4) text-muted-foreground",
	"data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-(--ring-default)",
);
