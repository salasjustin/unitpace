import { redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getDb } from "@/db/get-db.server";
import { getAuth } from "./get-auth.server";
import { SIGN_IN_PATH } from "./paths";
import { getCurrentRecruit } from "./recruits.server";

/** a recruit's own server function: a seat's session is refused as a signed-out one is */
export const recruitRequired = createMiddleware({ type: "function" }).server(
	async ({ next }) => {
		const recruit = await getCurrentRecruit(
			getAuth(),
			getDb(),
			getRequest().headers,
		);
		if (!recruit) throw redirect({ to: SIGN_IN_PATH });
		return next({ context: { recruit } });
	},
);
