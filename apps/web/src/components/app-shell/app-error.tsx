import { useEffect, useState } from "react";
import { AuthCard } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WayHome, type WayHomeProps } from "./way-home";

export type AppErrorProps = WayHomeProps & {
	/** logged, never drawn: a stack or a driver code tells the reader nothing to act on */
	error?: unknown;
	onRetry: () => void | Promise<void>;
	className?: string;
};

/**
 * what a screen becomes when its reads fail. the failure this exists for is a dropped request on
 * mobile data, so the retry is the press and the way home is the fallback.
 */
export function AppError({
	error,
	homePath,
	onRetry,
	renderLink,
	className,
}: AppErrorProps) {
	const [retrying, setRetrying] = useState(false);

	useEffect(() => {
		if (error === undefined) return;
		console.error("screen failed to load", error);
	}, [error]);

	const retry = () => {
		if (retrying) return;
		setRetrying(true);
		// a retry that fails again lands back on this screen, which is the report; the press reopens
		Promise.resolve(onRetry())
			.catch(() => {})
			.finally(() => setRetrying(false));
	};

	return (
		<AuthCard className={cn("max-w-(--auth-w)", className)}>
			<div className="flex flex-col gap-1.5">
				<h1 className="font-display text-h3">This page didn't load</h1>
				<p className="text-subtle text-muted-foreground">
					The connection may have dropped.
				</p>
			</div>
			<div className="flex flex-wrap gap-3">
				<Button
					aria-busy={retrying}
					aria-disabled={retrying}
					className="h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)"
					onClick={retry}
					type="button"
				>
					{retrying ? "Trying…" : "Try again"}
				</Button>
				<WayHome homePath={homePath} renderLink={renderLink} />
			</div>
		</AuthCard>
	);
}
