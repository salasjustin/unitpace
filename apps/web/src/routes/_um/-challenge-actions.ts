import { useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
	addChallengeFrom,
	addGroupToChallenge,
	addRowOnTheSpot,
	addRowToChallenge,
	moveChallengeWindow,
	moveRowToGroup,
	orderChallengeGroups,
	removeChallenge,
	removeChallengeGroup,
	removeChallengeRow,
	retitleChallenge,
	retitleChallengeGroup,
	setFirstDaysOfChallenge,
	setGoalOfChallenge,
	setMembersOfChallenge,
	setPrizeOfChallenge,
	setRowDials,
} from "@/challenge/compose-challenge.functions";
import type { ChallengeWriteResult } from "@/challenge/compose-challenge.server";
import type {
	CreateChallengeFrom,
	CreateChallengeFromResult,
} from "@/challenge/start-challenge.server";
import type { ChallengeComposerActions } from "@/components/challenge/challenge-composer";
import { whileSignedIn } from "../-signed-in";

/**
 * the composer's writes on one challenge. each comes back with its outcome rather than throwing,
 * so the screen words a refusal beside the control that earned it, and only a write that landed
 * re-reads
 */
export function useChallengeActions(
	challengeId: string,
): ChallengeComposerActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the control as a refusal that never clears
	const retitle = useServerFn(retitleChallenge);
	const move = useServerFn(moveChallengeWindow);
	const members = useServerFn(setMembersOfChallenge);
	const add = useServerFn(addRowToChallenge);
	const edit = useServerFn(setRowDials);
	const remove = useServerFn(removeChallengeRow);
	const aim = useServerFn(setGoalOfChallenge);
	const worth = useServerFn(setPrizeOfChallenge);
	const narrow = useServerFn(setFirstDaysOfChallenge);
	const addGroup = useServerFn(addGroupToChallenge);
	const renameGroup = useServerFn(retitleChallengeGroup);
	const orderGroups = useServerFn(orderChallengeGroups);
	const removeGroup = useServerFn(removeChallengeGroup);
	const place = useServerFn(moveRowToGroup);
	const addOnTheSpot = useServerFn(addRowOnTheSpot);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onRetitle: async (title) =>
			reread(retitle({ data: { challengeId, title } })),
		onMoveWindow: async (dates) =>
			reread(move({ data: { challengeId, ...dates } })),
		onSetMembers: async (agentCodes) =>
			reread(members({ data: { challengeId, agentCodes } })),
		onAddRow: async (row) => reread(add({ data: { challengeId, ...row } })),
		onEditRow: async (rowId, row) => reread(edit({ data: { rowId, ...row } })),
		onRemoveRow: async (rowId) => reread(remove({ data: { rowId } })),
		onSetGoal: async (goal) => reread(aim({ data: { challengeId, goal } })),
		onSetPrize: async (prize) =>
			reread(worth({ data: { challengeId, prize } })),
		onSetFirstDays: async (days) =>
			reread(narrow({ data: { challengeId, days } })),
		onAddGroup: async (name) =>
			reread(addGroup({ data: { challengeId, name } })),
		onRenameGroup: async (groupId, name) =>
			reread(renameGroup({ data: { groupId, name } })),
		onOrderGroups: async (groupIds) =>
			reread(orderGroups({ data: { challengeId, groupIds } })),
		onRemoveGroup: async (groupId) =>
			reread(removeGroup({ data: { groupId } })),
		onMoveRow: async (rowId, groupId) =>
			reread(place({ data: { rowId, groupId } })),
		onAddRowOnTheSpot: async (row) =>
			reread(addOnTheSpot({ data: { challengeId, ...row } })),
	};
}

/**
 * the new challenge modal's one write: a poster or an earlier challenge under the um's title and
 * dates. a copy that left nothing out goes straight to its composer; one that skipped a poster
 * line, or a refusal, comes back as it came for the modal to word, the new challenge's id with it
 */
export function useStartChallengeFrom(): (
	draft: Omit<CreateChallengeFrom, "actor">,
) => Promise<CreateChallengeFromResult> {
	const navigate = useNavigate();
	// through the router, as above: a dead session answers with a redirect the router follows
	const create = useServerFn(addChallengeFrom);
	return async (draft) => {
		const outcome = await whileSignedIn(create({ data: draft }));
		if (outcome.ok && outcome.skipped.length === 0) {
			await navigate({
				to: "/challenges/$challengeId/compose",
				params: { challengeId: outcome.id },
			});
			toast.success(`“${draft.title}” created.`);
		}
		return outcome;
	};
}

/** the challenge page's delete: back to the list once it is gone, and a refusal handed back as it came */
export function useDeleteChallenge(
	challengeId: string,
): () => Promise<ChallengeWriteResult> {
	const router = useRouter();
	const navigate = useNavigate();
	// through the router, as above: a dead session answers with a redirect the router follows
	const remove = useServerFn(removeChallenge);
	return async () => {
		const outcome = await whileSignedIn(remove({ data: { challengeId } }));
		if (outcome.ok) {
			// a screen held from before still lists the challenge, and a stale match only re-reads
			// behind what it shows; dropped, the list is read before it draws
			router.clearCache();
			await navigate({ to: "/challenges", replace: true });
		}
		return outcome;
	};
}
