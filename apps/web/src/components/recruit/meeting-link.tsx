import { ExternalLinkIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// on a line of its own the link is a target in itself: 44px on a finger; inside a sentence it
// takes the sentence's height
const ownLine = cn("flex min-h-11 items-center pointer-fine:min-h-0");

/** an online session's link, as typed, opening in a new tab; the write holds it to http or https */
export function MeetingLink({
	href,
	standalone = false,
	className,
}: {
	href: string;
	/** on a line of its own rather than inside a sentence */
	standalone?: boolean;
	className?: string;
}) {
	return (
		<a
			className={cn("break-all", standalone && ownLine, className)}
			href={href}
			rel="noopener noreferrer"
			target="_blank"
		>
			<span>
				{href}{" "}
				{/* in the text's own flow, so it trails the last line however the link wraps */}
				<ExternalLinkIcon aria-hidden="true" className="inline size-3" />
				<span className="sr-only">(opens in a new tab)</span>
			</span>
		</a>
	);
}
