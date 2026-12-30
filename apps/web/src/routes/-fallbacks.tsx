import {
	type ErrorComponentProps,
	useMatch,
	useRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppError } from "@/components/app-shell/app-error";
import { AppNotFound } from "@/components/app-shell/app-not-found";
import { AuthPage } from "@/components/auth/auth-page";
import { unit } from "@/unit";
import { renderLink } from "./-render-link";

/**
 * the routes a signed-in visitor calls home. the two seat areas are layouts drawing a header and a
 * `<main>` around everything below them; `/recruit` draws neither, so a fallback there frames itself
 */
const AREAS = [
	{ id: "/agent", homePath: "/agent", drawsFrame: true },
	{ id: "/_um", homePath: "/", drawsFrame: true },
	{ id: "/recruit", homePath: "/recruit", drawsFrame: false },
];

type FallbackFrame = {
	/** the home the visitor browsing here is allowed into */
	homePath: string;
	/** whether an area layout is already drawing the header and the `<main>` around this screen */
	framed: boolean;
};

/**
 * where a fallback screen stands, read off the id of the match it renders in.
 *
 * an error replaces its own match's component, so the area layout is around it only when the match
 * that failed sits below the layout. a not-found instead fills the boundary route's outlet, so the
 * deepest layout the address did reach is drawn either way.
 */
export function fallbackFrame(
	routeId: string | undefined,
	kind: "error" | "not-found",
): FallbackFrame {
	const area = AREAS.find(
		({ id }) => routeId === id || routeId?.startsWith(`${id}/`),
	);
	if (!area) return { homePath: "/", framed: false };
	return {
		homePath: area.homePath,
		framed: area.drawsFrame && (kind === "not-found" || routeId !== area.id),
	};
}

const useFallbackFrame = (kind: "error" | "not-found") =>
	fallbackFrame(
		useMatch({
			strict: false,
			shouldThrow: false,
			select: (match) => match.routeId,
		}),
		kind,
	);

function Frame({ framed, children }: { framed: boolean; children: ReactNode }) {
	if (framed) return children;
	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
			{children}
		</AuthPage>
	);
}

/** what every screen in the app becomes when its reads fail */
export function DefaultErrorScreen({ error }: ErrorComponentProps) {
	const router = useRouter();
	const { homePath, framed } = useFallbackFrame("error");
	return (
		<Frame framed={framed}>
			<AppError
				error={error}
				homePath={homePath}
				// unscoped: this screen is here because a load failed, so every read should run again
				onRetry={() => router.invalidate()}
				renderLink={renderLink}
			/>
		</Frame>
	);
}

/** what an address the router matched nothing for becomes */
export function DefaultNotFoundScreen() {
	const { homePath, framed } = useFallbackFrame("not-found");
	return (
		<Frame framed={framed}>
			<AppNotFound homePath={homePath} renderLink={renderLink} />
		</Frame>
	);
}
