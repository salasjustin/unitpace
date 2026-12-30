import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import type * as z from "zod";
import type { ConvertRecruitResult } from "@/auth/recruit-conversion.server";
import type {
	LinkRecruitResult,
	RemoveRecruitResult,
} from "@/recruit/off-app.server";
import type { linkRecruitInput } from "@/recruit/off-app-inputs";
import {
	linkRecruitToSignUp,
	makeRecruitAnAgent,
	removeRecruitByHand,
	setRecruitCode,
	setRecruitRoute,
	tickRecruitJourneyItem,
	untickRecruitJourneyItem,
} from "@/recruit/recruit-record.functions";
import type {
	SetRecruitAgentCodeResult,
	SetRecruitExamRouteResult,
	TickRecruitItemResult,
	UntickRecruitItemResult,
} from "@/recruit/recruit-record.server";
import type {
	recruitRef,
	setRecruitAgentCodeInput,
	setRecruitExamRouteInput,
	tickRecruitItemInput,
	untickRecruitItemInput,
} from "@/recruit/recruit-record-inputs";
import { whileSignedIn } from "../-signed-in";

/**
 * every write a recruit's page makes. each answers with its outcome rather than throwing, so the
 * page words a refusal beside the control that earned it, and each that lands re-reads the page —
 * a tick, a route or a code is the persisted one only after the next read. a removal that lands
 * leaves for the list instead, the page being gone
 */
export interface RecruitActions {
	onTick: (
		entry: z.input<typeof tickRecruitItemInput>,
	) => Promise<TickRecruitItemResult>;
	onUntick: (
		entry: z.input<typeof untickRecruitItemInput>,
	) => Promise<UntickRecruitItemResult>;
	onSetRoute: (
		entry: z.input<typeof setRecruitExamRouteInput>,
	) => Promise<SetRecruitExamRouteResult>;
	onSetAgentCode: (
		entry: z.input<typeof setRecruitAgentCodeInput>,
	) => Promise<SetRecruitAgentCodeResult>;
	onMakeAgent: (
		entry: z.input<typeof recruitRef>,
	) => Promise<ConvertRecruitResult>;
	onLink: (
		entry: z.input<typeof linkRecruitInput>,
	) => Promise<LinkRecruitResult>;
	onRemove: (entry: z.input<typeof recruitRef>) => Promise<RemoveRecruitResult>;
}

export function useRecruitActions(): RecruitActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the control as a refusal that never clears
	const tick = useServerFn(tickRecruitJourneyItem);
	const untick = useServerFn(untickRecruitJourneyItem);
	const setRoute = useServerFn(setRecruitRoute);
	const setCode = useServerFn(setRecruitCode);
	const makeAgent = useServerFn(makeRecruitAnAgent);
	const link = useServerFn(linkRecruitToSignUp);
	const remove = useServerFn(removeRecruitByHand);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onTick: async (data) => reread(tick({ data })),
		onUntick: async (data) => reread(untick({ data })),
		onSetRoute: async (data) => reread(setRoute({ data })),
		onSetAgentCode: async (data) => reread(setCode({ data })),
		onMakeAgent: async (data) => reread(makeAgent({ data })),
		onLink: async (data) => reread(link({ data })),
		onRemove: async (data) => {
			const outcome = await whileSignedIn(remove({ data }));
			if (outcome.ok) {
				// a cached list re-reads in the background, drawing the removed recruit until it lands
				router.clearCache({
					filter: (match) => match.routeId === "/_um/recruitment/",
				});
				await router.navigate({ to: "/recruitment" });
			}
			return outcome;
		},
	};
}
