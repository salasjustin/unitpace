import { cn } from "@/lib/utils";

/**
 * one choice in a radix single ToggleGroup: 44px on a finger, the phone's control height on a
 * mouse. the width holds 44 whatever the pointer — a one- or two-character variant a um writes
 * would fall under it. chosen reads as the solid fill — the one selected treatment the drawn screens use, so a
 * second sheet never draws a second one
 */
export const choicePill = cn(
	"inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-pill border border-input bg-card px-3.5 text-ui outline-none pointer-fine:min-h-10",
	"hover:bg-muted focus-visible:shadow-(--ring-focus) aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground",
);
