import { cn } from "@/lib/utils";

// the shapes a destructive press takes over the vendored `destructive` variant, which is a tint.
// a .tsx so the conformance gate, which reads only .tsx, sees these class names

/** a confirm's committing press, drawn solid; no hover step is held */
export const dangerSolid = cn("bg-destructive text-white hover:bg-destructive");

/** an outline press that ends something: the outline's shape, in the danger ink */
export const dangerOutline = cn("border-destructive bg-background");

/** a bare-text or icon press that ends something: no fill at rest */
export const dangerGhost = cn("bg-transparent");
