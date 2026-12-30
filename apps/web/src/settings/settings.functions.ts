import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { monthOf } from "@/lib/manila-month";
import { saveSalesTargets } from "./sales-targets.server";
import { salesTargetsInput } from "./settings-inputs";

/**
 * Performance's *Edit targets* dialog. the month it takes effect from is read here, so a stale tab
 * can't back-date the pair onto a month already measured against the old one
 */
export const saveUnitSalesTargets = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(salesTargetsInput)
	.handler(({ data }) =>
		saveSalesTargets(getDb(), data, monthOf(manilaDate())),
	);
