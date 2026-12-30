import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { getDb } from "@/db/get-db.server";
import { getAuth } from "./get-auth.server";
import { getCurrentRecruit } from "./recruits.server";

/** the signed-in recruit for `/recruit`'s guard and the post-sign-in redirect, or null — for a seat too */
export const getSignedInRecruit = createServerFn({ method: "GET" }).handler(
	async () => {
		setResponseHeader("Cache-Control", "no-store");
		const recruit = await getCurrentRecruit(
			getAuth(),
			getDb(),
			getRequest().headers,
		);
		return recruit && { recruit };
	},
);
