import { createRouter } from "@tanstack/react-router";
import { DefaultErrorScreen, DefaultNotFoundScreen } from "./routes/-fallbacks";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	return createRouter({
		routeTree,
		scrollRestoration: true,
		defaultErrorComponent: DefaultErrorScreen,
		defaultNotFoundComponent: DefaultNotFoundScreen,
	});
}
