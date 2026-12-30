import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import type * as z from "zod";
import {
	cancelSession,
	editSession,
	markAttendance,
	scheduleSession,
} from "@/recruit/recruit-session.functions";
import type {
	CancelRecruitSessionResult,
	EditRecruitSessionResult,
	MarkSessionAttendanceResult,
	ScheduleRecruitSessionResult,
} from "@/recruit/recruit-session.server";
import type {
	cancelRecruitSessionInput,
	editRecruitSessionInput,
	markSessionAttendanceInput,
	scheduleRecruitSessionInput,
} from "@/recruit/recruit-session-inputs";
import { whileSignedIn } from "../-signed-in";

/**
 * every write the sessions page makes. each answers with its outcome rather than throwing, so the
 * page words a refusal beside the control that earned it, and each that lands re-reads the page
 */
export interface SessionActions {
	onSchedule: (
		entry: z.input<typeof scheduleRecruitSessionInput>,
	) => Promise<ScheduleRecruitSessionResult>;
	onEdit: (
		entry: z.input<typeof editRecruitSessionInput>,
	) => Promise<EditRecruitSessionResult>;
	onCancel: (
		entry: z.input<typeof cancelRecruitSessionInput>,
	) => Promise<CancelRecruitSessionResult>;
	onMarkAttendance: (
		entry: z.input<typeof markSessionAttendanceInput>,
	) => Promise<MarkSessionAttendanceResult>;
}

export function useSessionActions(): SessionActions {
	const router = useRouter();
	// through the router: once the session dies, `umRequired` answers every write with a redirect,
	// and a direct call hands that to the control as a refusal that never clears
	const schedule = useServerFn(scheduleSession);
	const edit = useServerFn(editSession);
	const cancel = useServerFn(cancelSession);
	const mark = useServerFn(markAttendance);

	const reread = async <T extends { ok: boolean }>(call: Promise<T>) => {
		const outcome = await whileSignedIn(call);
		if (outcome.ok) await router.invalidate();
		return outcome;
	};

	return {
		onSchedule: async (data) => reread(schedule({ data })),
		onEdit: async (data) => reread(edit({ data })),
		onCancel: async (data) => reread(cancel({ data })),
		onMarkAttendance: async (data) => reread(mark({ data })),
	};
}
