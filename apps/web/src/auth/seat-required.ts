import { redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getDb } from "@/db/get-db.server";
import { getAuth } from "./get-auth.server";
import { enterArea } from "./guards";
import { SIGN_IN_PATH } from "./paths";
import { getCurrentSeat } from "./seats.server";

/** a server function's own auth: the handler is reachable without the route that renders its ui */
export const seatRequired = createMiddleware({ type: "function" }).server(
	async ({ next }) => {
		const seat = await getCurrentSeat(getAuth(), getDb(), getRequest().headers);
		if (!seat) throw redirect({ to: SIGN_IN_PATH });
		return next({ context: { seat } });
	},
);

/** the same for a um-only handler: `enterArea` decides here as it does in the route, so the two can't drift */
export const umRequired = createMiddleware({ type: "function" }).server(
	async ({ next }) => {
		const seat = await getCurrentSeat(getAuth(), getDb(), getRequest().headers);
		return next({ context: enterArea("um", seat && { seat }) });
	},
);
