import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import type * as z from "zod";
import {
	addRecruitJourneyItem,
	moveRecruitJourneyItem,
	renameRecruitJourneyItem,
	reorderRecruitJourneyItems,
} from "@/recruit/journey.functions";
import type {
	AddJourneyItemResult,
	MoveJourneyItemResult,
	RenameJourneyItemResult,
	ReorderJourneyItemsResult,
} from "@/recruit/journey.server";
import type {
	addJourneyItemInput,
	moveJourneyItemInput,
	renameJourneyItemInput,
	reorderJourneyItemsInput,
} from "@/recruit/journey-inputs";
import { whileSignedIn } from "../-signed-in";

/**
 * every write the requirements screen makes. each answers with its outcome rather than throwing, so
 * the screen words a refusal beside the control that earned it, and each that lands re-reads the
 * journey — an order or a group is the persisted one only after the next read
 */
export interface JourneyActions {
	onAdd: (
		entry: z.input<typeof addJourneyItemInput>,
	) => Promise<AddJourneyItemResult>;
	onRename: (
		entry: z.input<typeof renameJourneyItemInput>,
	) => Promise<RenameJourneyItemResult>;
	onReorder: (
		entry: z.input<typeof reorderJourneyItemsInput>,
	) => Promise<ReorderJourneyItemsResult>;
	onMove: (
		entry: z.input<typeof moveJourneyItemInput>,
	) => Promise<MoveJourneyItemResult>;
}

export function useJourneyActions(): JourneyActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the control as a refusal that never clears
	const add = useServerFn(addRecruitJourneyItem);
	const rename = useServerFn(renameRecruitJourneyItem);
	const reorder = useServerFn(reorderRecruitJourneyItems);
	const move = useServerFn(moveRecruitJourneyItem);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onAdd: async (data) => reread(add({ data })),
		onRename: async (data) => reread(rename({ data })),
		onReorder: async (data) => reread(reorder({ data })),
		onMove: async (data) => reread(move({ data })),
	};
}
