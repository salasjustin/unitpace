import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

type HomeIcon = ComponentType<{ className?: string }>;

const homeCard = cn(
	"flex w-full items-center gap-3.5 rounded-lg bg-card p-4 text-left no-underline outline-none focus-visible:shadow-(--ring-focus)",
);

function HomeCardFace({
	icon: Icon,
	children,
}: {
	icon: HomeIcon;
	children: ReactNode;
}) {
	return (
		<>
			<span
				aria-hidden="true"
				className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted"
			>
				<Icon className="size-5" />
			</span>
			{children}
			<ChevronRightIcon
				aria-hidden="true"
				className="ml-auto size-4.5 shrink-0 text-(--text-placeholder)"
			/>
		</>
	);
}

/**
 * one of Home's things: a tile, what it opens, and a chevron. it is its sheet's own trigger, so
 * radix's props land on the button and every close hands focus back to it
 */
export function HomePress({
	icon,
	label,
	className,
	...props
}: ComponentProps<"button"> & {
	icon: HomeIcon;
	label: string;
}) {
	return (
		<button {...props} className={cn(homeCard, className)} type="button">
			<HomeCardFace icon={icon}>
				<span className="font-display text-brand-lg">{label}</span>
			</HomeCardFace>
		</button>
	);
}
