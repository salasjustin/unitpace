import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

/**
 * the signed-out frame: unit brand above one column of cards.
 * `narrow` (sign in, code, notices) drops the card frame on phones; `wide` (claim) keeps it.
 */
export function AuthPage({
	unitName,
	unitMarkSrc,
	width = "narrow",
	children,
	className,
}: {
	unitName: string;
	/** served path of the unit's mark image, which carries its own background */
	unitMarkSrc: string;
	width?: "narrow" | "wide";
	children: ReactNode;
	className?: string;
}) {
	return (
		<main
			data-width={width}
			className={cn(
				"group/auth grid min-h-dvh place-items-center bg-(--surface-muted) px-4 py-6 data-[width=narrow]:max-md:place-items-start data-[width=narrow]:max-md:bg-card data-[width=narrow]:max-md:px-6 data-[width=narrow]:max-md:pt-14 data-[width=narrow]:max-md:pb-8 md:px-8 md:py-12",
				className,
			)}
		>
			<div
				className={cn(
					"flex w-full flex-col gap-7",
					width === "narrow" ? "max-w-(--auth-w)" : "max-w-(--claim-w)",
				)}
			>
				<div className="flex items-center gap-3">
					{/* decorative: the unit's name reads beside it */}
					<img
						src={unitMarkSrc}
						alt=""
						className="size-10 shrink-0 rounded-md"
					/>
					<p className="min-w-0 truncate text-brand-lg">{unitName}</p>
				</div>
				{children}
			</div>
		</main>
	);
}

export function AuthCard({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<section
			className={cn(
				"flex flex-col gap-5 rounded-md bg-card p-7 group-data-[width=narrow]/auth:max-md:p-0 group-data-[width=wide]/auth:shadow-(--ring-default) md:shadow-(--ring-default)",
				className,
			)}
		>
			{children}
		</section>
	);
}

/** the refusal a whole form or method got, not one field's */
export function FormAlert({ message }: { message: string }) {
	return (
		<Alert className="rounded-md border-0 px-3.5 py-3 text-destructive shadow-(--ring-destructive)">
			<CircleAlertIcon aria-hidden="true" />
			<AlertDescription>
				{/* the role sits on a child: the vendored description's cn would drop it beside a colour */}
				<span className="text-note text-(--text-subtle)">{message}</span>
			</AlertDescription>
		</Alert>
	);
}

export function MethodDivider({ children }: { children: ReactNode }) {
	return (
		<div className="flex items-center gap-3">
			<Separator className="flex-1" />
			<span className="text-caption text-(--text-placeholder)">{children}</span>
			<Separator className="flex-1" />
		</div>
	);
}

/** full-width auth control sizing, taller on phones as the phone canvas draws it; through cn so the conformance gate reads it */
export const authControl = cn("h-13 w-full rounded-lg md:h-10 md:rounded-md");

export function AuthButtonLabel({ children }: { children: ReactNode }) {
	return <span className="text-button-lg md:text-ui">{children}</span>;
}
