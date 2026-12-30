import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import type { ClientStep } from "@/activity/funnels";
import {
	correctMyClientMove,
	moveMyClient,
	removeMyClientMove,
	saveMyClientDetails,
} from "@/clients/clients.functions";
import type {
	ClientDetailsDraft,
	CorrectMoveResult,
	MoveClientResult,
	RemoveMoveResult,
	SaveDetailsResult,
} from "@/clients/clients.server";
import { whileSignedIn } from "../-signed-in";

/** the details as a sheet submits them: the client is the page's, never a field on the form */
export type DetailsEntry = Omit<ClientDetailsDraft, "clientId">;

/** the *Presented* sheet's one submit: the day, whether the um was there, and what they learned */
export interface PresentEntry {
	date: string;
	/** the um's code when the um was there */
	helpedBy?: string;
	details: DetailsEntry;
}

/**
 * every write the client's page makes. each one answers with the outcome rather than throwing, so
 * the screen reports a refusal beside the control that made it, and each re-reads the page on
 * success — a client's status is derived from their moves, so the next read is the persisted one
 */
export interface ClientActions {
	onPresent: (
		entry: PresentEntry,
	) => Promise<SaveDetailsResult | MoveClientResult>;
	/** *Close* and *Submit*: each its own press on a step the client has not reached */
	onMove: (entry: {
		step: ClientStep;
		date: string;
	}) => Promise<MoveClientResult>;
	onSaveDetails: (details: DetailsEntry) => Promise<SaveDetailsResult>;
	onCorrectMove: (correction: {
		activityId: string;
		date: string;
		helpedBy?: string;
	}) => Promise<CorrectMoveResult>;
	onRemoveMove: (activityId: string) => Promise<RemoveMoveResult>;
}

export function useClientActions(clientId: string): ClientActions {
	const router = useRouter();
	// through the router: once the session dies, `seatRequired` answers every write with a redirect,
	// and a direct call hands that to the page as a refusal that never clears
	const move = useServerFn(moveMyClient);
	const saveDetails = useServerFn(saveMyClientDetails);
	const correct = useServerFn(correctMyClientMove);
	const remove = useServerFn(removeMyClientMove);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		// the details lead the step: a presentation refused on its day leaves what the agent learned
		// about the client written, which is theirs to keep either way
		onPresent: async ({ date, helpedBy, details }) => {
			const saved = await whileSignedIn(
				saveDetails({ data: { clientId, ...details } }),
			);
			if (!saved.ok) return saved;
			const moved = await whileSignedIn(
				move({ data: { clientId, step: "presented", date, helpedBy } }),
			);
			// the details landed whatever the day turned out to be, so the re-read is unconditional
			// from here: a page left holding the old ones would disagree with the record
			await router.invalidate();
			return moved;
		},
		onMove: async (entry) => reread(move({ data: { clientId, ...entry } })),
		onSaveDetails: async (details) =>
			reread(saveDetails({ data: { clientId, ...details } })),
		onCorrectMove: async (correction) => reread(correct({ data: correction })),
		onRemoveMove: async (activityId) =>
			reread(remove({ data: { activityId } })),
	};
}
