import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
	logUnitEvent,
	removeUnitEventGroup,
	untickUnitEventAttendee,
} from "@/activity/unit-event.functions";
import type { UnitEventActions } from "@/components/um/unit-event-section";
import { whileSignedIn } from "../-signed-in";

/**
 * every write *Log a unit activity* makes. each answers with the outcome rather than throwing, so
 * the screen reports a refusal beside the control that made it, and each re-reads the page on success:
 * the three lists the screen draws are all derived from the same rows, and a removed tick leaving
 * its group is what makes the um's second press succeed rather than refuse
 */
export function useUnitEventActions(): UnitEventActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the page as a refusal that never clears
	const log = useServerFn(logUnitEvent);
	const untick = useServerFn(untickUnitEventAttendee);
	const removeGroup = useServerFn(removeUnitEventGroup);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onLog: async (entry) => reread(log({ data: entry })),
		onUntick: async (row) => reread(untick({ data: row })),
		onRemoveEvent: async (rows) => reread(removeGroup({ data: { rows } })),
	};
}
