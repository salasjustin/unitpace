import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { RECENT_SALES_PAGE, readRecentSales } from "./issued-sales.server";
import { recentSalesInput } from "./issued-sales-inputs";

/** a page of the unit's issued sales, newest first, under production's chart */
export const getRecentSales = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(recentSalesInput)
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readRecentSales(getDb(), { ...data, limit: RECENT_SALES_PAGE });
	});
