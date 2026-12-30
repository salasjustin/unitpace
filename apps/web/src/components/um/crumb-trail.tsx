import type { ReactElement, ReactNode, Ref } from "react";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cn } from "@/lib/utils";

export interface CrumbTrailProps {
	/** the crumb back: the route's own link element, carrying both its label and where it goes */
	back: ReactElement;
	/** the page you are on: the last crumb, and not a link — and the screen's h1 unless `heading` is false */
	current: string;
	/** for a caller that lands focus on the page heading; makes it focusable, never tabbable */
	headingRef?: Ref<HTMLHeadingElement>;
	/** false leaves the h1 to the page, whose own heading sits below the trail */
	heading?: boolean;
	/** what acts on the page's whole subject, set at the row's far end */
	actions?: ReactNode;
	className?: string;
}

/**
 * the screen's heading, drawn as a trail: one link back, then the page you are on as the h1.
 *
 * the vendored list sizes itself `text-sm`, which tailwind emits after every type role and so
 * wins over one passed down to it — each `li` carries `text-note` instead, where nothing collides.
 */
export function CrumbTrail({
	back,
	current,
	headingRef,
	heading = true,
	actions,
	className,
}: CrumbTrailProps) {
	const trail = (
		<Breadcrumb className={actions === undefined ? className : "min-w-0"}>
			<BreadcrumbList className="gap-2 sm:gap-2">
				<BreadcrumbItem className="text-note font-medium">
					{/* the base layer paints and underlines every `a` directly, so the crumb's own
					    colour has to land on the anchor rather than be inherited from the list */}
					<BreadcrumbLink
						asChild
						className="text-muted-foreground no-underline"
					>
						{back}
					</BreadcrumbLink>
				</BreadcrumbItem>
				<BreadcrumbSeparator className="text-note font-medium">
					<span className="text-(--slate-300)">/</span>
				</BreadcrumbSeparator>
				<BreadcrumbItem className="text-note font-medium">
					{/* preflight leaves an h1 inheriting size and weight, so it reads as the crumb it is */}
					{heading ? (
						<h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
							<BreadcrumbPage className="font-medium" {...notALink}>
								{current}
							</BreadcrumbPage>
						</h1>
					) : (
						<BreadcrumbPage className="font-medium">{current}</BreadcrumbPage>
					)}
				</BreadcrumbItem>
			</BreadcrumbList>
		</Breadcrumb>
	);
	if (actions === undefined) return trail;
	return (
		<div className={cn("flex items-center justify-between gap-4", className)}>
			{trail}
			{actions}
		</div>
	);
}

// the vendored crumb is a disabled link, which inside the h1 announces the heading as one. spread,
// because lint reads a written-out undefined role as an invalid role
const notALink = { role: undefined, "aria-disabled": undefined };
