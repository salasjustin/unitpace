import type { PersistencyMissing } from "@/auth/signed-in.server";
import { monthLabel } from "@/components/agent/format";

/**
 * the persistency (!)'s accessible name, for the month the page opens on: read after the nav item's
 * own label, which already names the subject. undefined for no mark
 */
export function updateNotice(missing: PersistencyMissing | null) {
	if (!missing || missing.count === 0) return undefined;
	return `not entered for ${monthLabel(missing.month)}`;
}
