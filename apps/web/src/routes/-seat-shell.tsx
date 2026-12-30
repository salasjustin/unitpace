import { useLocation, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { authClient } from "@/auth/client";
import { SIGN_IN_PATH } from "@/auth/paths";
import type { Seat } from "@/auth/seats.server";
import { AppShell, type NavNotices } from "@/components/app-shell/app-shell";
import type { RoleView } from "@/components/app-shell/nav";
import { unit } from "@/unit";
import { renderLink } from "./-render-link";

export { unit } from "@/unit";

export function SeatShell({
	view,
	seat,
	notices,
	children,
}: {
	view: RoleView;
	seat: Seat;
	/** the (!) beside a nav item; the um area's Update while persistency is missing */
	notices?: NavNotices;
	children: ReactNode;
}) {
	const router = useRouter();
	const currentPath = useLocation({ select: (l) => l.pathname });

	const onSignOut = async () => {
		await authClient.signOut();
		await router.navigate({ to: SIGN_IN_PATH });
	};

	return (
		<AppShell
			view={view}
			role={seat.role}
			notices={notices}
			currentPath={currentPath}
			unitName={unit.name}
			unitMarkSrc={unit.markSrc}
			user={{ displayName: seat.name, avatarUrl: seat.image }}
			onSignOut={onSignOut}
			renderLink={renderLink}
		>
			{children}
		</AppShell>
	);
}
