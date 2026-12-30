import {
	createFileRoute,
	type ErrorComponentProps,
	Link,
	Outlet,
} from "@tanstack/react-router";
import { enterArea, isUmOnlyRefusal } from "@/auth/guards";
import { getSignedInSeat } from "@/auth/seats.functions";
import {
	AuthButtonLabel,
	AuthCard,
	AuthPage,
	authControl,
} from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { DefaultErrorScreen } from "../-fallbacks";
import { SeatShell, unit } from "../-seat-shell";
import { updateNotice } from "./-update-notice";

// pathless: the um area sits at the site root beside /sign-in, /claim, /agent and /api
export const Route = createFileRoute("/_um")({
	beforeLoad: async () => enterArea("um", await getSignedInSeat()),
	errorComponent: UmAreaError,
	component: Layout,
});

function Layout() {
	const { seat, persistencyMissing } = Route.useRouteContext();
	const persistency = updateNotice(persistencyMissing);
	return (
		<SeatShell
			notices={persistency ? { persistency } : undefined}
			seat={seat}
			view="um"
		>
			<Outlet />
		</SeatShell>
	);
}

function UmAreaError(props: ErrorComponentProps) {
	if (!isUmOnlyRefusal(props.error)) return <DefaultErrorScreen {...props} />;
	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
			<AuthCard>
				<div className="flex flex-col gap-1.5">
					<h1 className="font-display text-h3">
						This page is for the unit manager
					</h1>
					<p className="text-subtle text-muted-foreground">
						Your numbers are on your own home page.
					</p>
				</div>
				<Button asChild className={authControl}>
					<Link className="no-underline" to="/agent">
						<AuthButtonLabel>Go to my home</AuthButtonLabel>
					</Link>
				</Button>
			</AuthCard>
		</AuthPage>
	);
}
