import { fillStepDone, type NextToDo } from "emails/fill";
import type { RecruitmentGroup } from "@/activity/funnels";
import type { AuthDeps } from "@/auth/auth.server";
import { emailBrand, sendEmail } from "@/auth/mailer";
import { RECRUIT_PATH } from "@/auth/paths";
import type { JourneyItemKind } from "@/db/schema";
import {
	type LogTableTop,
	type LogTableTopResult,
	logTableTop,
	type RecruitPage,
	readRecruit,
	type TickRecruitItem,
	type TickRecruitItemResult,
	tickRecruitItem,
} from "./recruit-record.server";

/**
 * the admin's tick, and the step email once it completes a group for a recruit who has signed in:
 * at most one per group, since a correction or the second of a double press completes nothing. the
 * send follows the write, and a failed one is logged and leaves the tick standing
 */
export async function tickRecruitItemAndEmail(
	deps: AuthDeps,
	tick: TickRecruitItem,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<TickRecruitItemResult> {
	const result = await tickRecruitItem(deps.db, tick, today);
	if (result.ok) {
		await emailOnceCompleted(
			deps,
			tick.recruitId,
			result.completedGroup,
			today,
		);
	}
	return result;
}

/** an agent's table top, with the same step email the admin's tick sends when it closes the step */
export async function logTableTopAndEmail(
	deps: AuthDeps,
	tableTop: LogTableTop,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<LogTableTopResult> {
	const result = await logTableTop(deps.db, tableTop, today);
	if (result.ok) {
		await emailOnceCompleted(
			deps,
			tableTop.recruitId,
			result.completedGroup,
			today,
		);
	}
	return result;
}

async function emailOnceCompleted(
	deps: AuthDeps,
	recruitId: string,
	completedGroup: RecruitmentGroup | null,
	today: string,
) {
	if (completedGroup === null) return;
	const sending = emailStepDone(deps, recruitId, completedGroup, today);
	if (deps.waitUntil) deps.waitUntil(sending);
	else await sending;
}

async function emailStepDone(
	{ env, db, mailer }: AuthDeps,
	recruitId: string,
	cleared: RecruitmentGroup,
	today: string,
) {
	try {
		const page = await readRecruit(db, recruitId, today);
		// an address never signed in with is unproven: anyone could have typed it at sign-up. one
		// added by hand has none
		if (page === null || !page.signedIn || page.email === null) return;
		await sendEmail({ env, mailer }, "step done", {
			to: page.email,
			...fillStepDone({
				...emailBrand(env),
				cleared: groupName(page, cleared),
				next: nextToDo(page),
				link: new URL(RECRUIT_PATH, env.BETTER_AUTH_URL).toString(),
			}),
		});
	} catch (error) {
		// sendEmail logs its own failures; this is the read before it
		console.error("email not sent: step done", error);
	}
}

const groupName = (page: RecruitPage, id: RecruitmentGroup) =>
	page.groups.find((group) => group.id === id)?.name ?? id;

function nextToDo(page: RecruitPage): NextToDo | null {
	if (page.currentGroup === "done" || page.nextItem === null) return null;
	const nextId = page.nextItem.id;
	const group = page.groups.find((one) => one.id === page.currentGroup);
	const item = group?.items.find((one) => one.id === nextId);
	if (group === undefined || item === undefined) return null;
	return { step: group.name, item: item.name, kind: toDoKind(item.kind) };
}

const toDoKind = (kind: JourneyItemKind): NextToDo["kind"] => {
	switch (kind) {
		case "payment":
			return "payment";
		case "coded-on":
		case "agent-code":
			return "from-carrier";
		case "tick":
		case "dated":
			return "task";
	}
};
