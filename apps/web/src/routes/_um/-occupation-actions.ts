import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
	addOccupation,
	foldOccupation,
	leaveOccupation,
} from "@/activity/occupation-sweep.functions";
import type { OccupationSweepActions } from "@/components/um/occupation-sweep";
import { whileSignedIn } from "../-signed-in";

/**
 * the sweep's three answers. each comes back with its outcome rather than throwing, so the screen
 * words a refusal beside the control that earned it, and only an answer that landed re-reads:
 * every one that does takes its own row out of the sweep, which is the report for the rest
 */
export function useOccupationActions(): OccupationSweepActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the row as a refusal that never clears
	const add = useServerFn(addOccupation);
	const fold = useServerFn(foldOccupation);
	const leave = useServerFn(leaveOccupation);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onAdd: async (data) => reread(add({ data })),
		onFold: async (data) => reread(fold({ data })),
		onLeave: async (data) => reread(leave({ data })),
	};
}
