import { Button } from "@/components/ui/button";
import type { RenderLink } from "./app-shell";

/** the way back into the app both refusal screens offer, worded and styled once */
export type WayHomeProps = {
	/** the home the seat is allowed into: the um area's root, or `/agent` */
	homePath: string;
	/** the seat's router passes its Link here, the way the shell's nav takes one */
	renderLink: RenderLink;
};

export function WayHome({ homePath, renderLink }: WayHomeProps) {
	return (
		<Button asChild className="h-10 self-start px-4.5" variant="outline">
			{renderLink({
				to: homePath,
				// a press carries no current-page mark; exact only stops Link claiming one under it
				exact: true,
				className: "no-underline hover:text-foreground",
				children: "Go home",
			})}
		</Button>
	);
}
