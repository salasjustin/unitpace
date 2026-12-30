import { AuthCard } from "@/components/auth/auth-page";
import { cn } from "@/lib/utils";
import { WayHome, type WayHomeProps } from "./way-home";

export type AppNotFoundProps = WayHomeProps & {
	className?: string;
};

/** the address matched nothing. there is no read to retry, so the way home is the only press. */
export function AppNotFound({
	homePath,
	renderLink,
	className,
}: AppNotFoundProps) {
	return (
		<AuthCard className={cn("max-w-(--auth-w)", className)}>
			<div className="flex flex-col gap-1.5">
				<h1 className="font-display text-h3">We can't find that page</h1>
				<p className="text-subtle text-muted-foreground">
					The link may be old, or the address may be wrong.
				</p>
			</div>
			<WayHome homePath={homePath} renderLink={renderLink} />
		</AuthCard>
	);
}
