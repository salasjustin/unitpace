import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { readImportContext } from "./import-context.server";

/** what the um's draft is read against, asked for once before anything she drops is written */
export const getImportContext = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(async () => {
		setResponseHeader("Cache-Control", "no-store");
		return readImportContext(getDb());
	});
