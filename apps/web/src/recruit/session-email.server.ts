import { and, eq, gte, inArray } from "drizzle-orm";
import {
	fillSessionCancelled,
	fillSessionInvite,
	fillSessionMoved,
	type SessionData,
} from "emails/fill";
import type { AuthDeps } from "@/auth/auth.server";
import { type EmailMessage, emailBrand, sendEmail } from "@/auth/mailer";
import { RECRUIT_PATH } from "@/auth/paths";
import type { Db } from "@/db/client";
import {
	journeyItem,
	recruit,
	recruitSession,
	recruitSessionMember,
	user,
} from "@/db/schema";
import { CAREER_PREVIEW_ITEM } from "./career-preview";
import {
	type LinkRecruit,
	type LinkRecruitResult,
	linkRecruit,
} from "./off-app.server";
import {
	type CancelRecruitSession,
	type CancelRecruitSessionResult,
	type EditRecruitSession,
	type EditRecruitSessionResult,
	type ScheduleRecruitSession,
	type ScheduleRecruitSessionResult,
	type SessionFields,
	type SessionLeft,
	writeCancel,
	writeEdit,
	writeSchedule,
} from "./recruit-session.server";

/**
 * a career preview's schedule, and the invite to each member signed in, with a cancellation for any
 * other preview a move took them out of; another item's sessions send nothing. the send follows the
 * write, and a failed one is logged and leaves the schedule standing
 */
export async function scheduleRecruitSessionAndEmail(
	deps: AuthDeps,
	draft: ScheduleRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<ScheduleRecruitSessionResult> {
	const result = await writeSchedule(deps.db, draft, today);
	if (!result.ok) return result;
	// a session already held is on record for attendance, and nobody is to come to it
	if (draft.itemId === CAREER_PREVIEW_ITEM && draft.heldOn >= today) {
		await after(deps, "session invite", async () => {
			const item = await careerPreviewName(deps.db);
			return [
				...(await toldCancelled(deps, item, result.left)),
				...addressed(await addressesOf(deps.db, result.joined), () =>
					fillSessionInvite(sessionData(deps, { ...draft, item })),
				),
			];
		});
	}
	return { ok: true, sessionId: result.sessionId };
}

/**
 * a career preview's edit, and its emails: an invite to each member the batch adds, a cancellation
 * to each it drops or a move takes out of another preview, and the session as it now stands to each
 * staying — only when its day, time, place or link changed
 */
export async function editRecruitSessionAndEmail(
	deps: AuthDeps,
	change: EditRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<EditRecruitSessionResult> {
	const result = await writeEdit(deps.db, change, today);
	if (!result.ok) return result;
	const { was, is, joined, dropped, members, left } = result;
	if (is.itemId === CAREER_PREVIEW_ITEM) {
		await after(deps, "session edit", async () => {
			const item = await careerPreviewName(deps.db);
			// a day already past is on record for attendance, and nobody is to come to it
			const ahead = is.heldOn >= today;
			const staying =
				ahead && hasMoved(was, is)
					? members.filter((one) => !joined.includes(one))
					: [];
			const [told, invited, cancelled, moved] = await Promise.all([
				toldCancelled(deps, item, left),
				addressesOf(deps.db, ahead ? joined : []),
				addressesOf(deps.db, dropped),
				addressesOf(deps.db, staying),
			]);
			return [
				...told,
				...addressed(invited, () =>
					fillSessionInvite(sessionData(deps, { ...is, item })),
				),
				...addressed(cancelled, () =>
					fillSessionCancelled(sessionData(deps, { ...was, item })),
				),
				...addressed(moved, () =>
					fillSessionMoved(sessionData(deps, { ...is, item })),
				),
			];
		});
	}
	return { ok: true };
}

/** one email to each member, built only when someone is to get it */
const addressed = (
	members: { email: string }[],
	build: () => Omit<EmailMessage, "to">,
): EmailMessage[] => {
	if (members.length === 0) return [];
	const email = build();
	return members.map(({ email: to }) => ({ to, ...email }));
};

const hasMoved = (was: SessionFields, now: SessionFields) =>
	was.heldOn !== now.heldOn ||
	was.startsAt !== now.startsAt ||
	was.place !== now.place ||
	was.meetingLink !== now.meetingLink;

/** a career preview's cancellation, told to every member signed in */
export async function cancelRecruitSessionAndEmail(
	deps: AuthDeps,
	cancel: CancelRecruitSession,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<CancelRecruitSessionResult> {
	const result = await writeCancel(deps.db, cancel, today);
	if (!result.ok) return result;
	const { cancelled } = result;
	if (cancelled?.session.itemId === CAREER_PREVIEW_ITEM) {
		await after(deps, "session cancelled", async () =>
			toldCancelled(deps, await careerPreviewName(deps.db), [cancelled]),
		);
	}
	return { ok: true };
}

/** a cancellation to each member signed in that a write took out of a career preview */
async function toldCancelled(
	deps: AuthDeps,
	/** the career preview's name */
	item: string,
	left: SessionLeft[],
) {
	const told = await Promise.all(
		left.map(async ({ session, recruitIds }) =>
			addressed(await addressesOf(deps.db, recruitIds), () =>
				fillSessionCancelled(sessionData(deps, { ...session, item })),
			),
		),
	);
	return told.flat();
}

/**
 * a link, and an invite to the sign-up for each upcoming career preview it put them in: the ones the
 * record added by hand was down for, which reached no one until now
 */
export async function linkRecruitAndEmail(
	deps: AuthDeps,
	link: LinkRecruit,
	/** manila yyyy-mm-dd */
	today: string,
): Promise<LinkRecruitResult> {
	const before = await upcomingPreviewsOf(deps.db, link.signUpId, today);
	const result = await linkRecruit(deps.db, link, today);
	if (result.ok) {
		await after(deps, "session invite", async () => {
			const joined = (
				await upcomingPreviewsOf(deps.db, link.signUpId, today)
			).filter((sessionId) => !before.includes(sessionId));
			const signUp = await addressesOf(deps.db, [link.signUpId]);
			const invites = await Promise.all(
				joined.map(async (sessionId) => {
					const session = await readSessionForEmail(deps.db, sessionId);
					return session
						? addressed(signUp, () =>
								fillSessionInvite(sessionData(deps, session)),
							)
						: [];
				}),
			);
			return invites.flat();
		});
	}
	return result;
}

/** the career previews held today or later the recruit is down for */
const upcomingPreviewsOf = async (db: Db, recruitId: string, today: string) =>
	(
		await db
			.select({ id: recruitSession.id })
			.from(recruitSessionMember)
			.innerJoin(
				recruitSession,
				eq(recruitSession.id, recruitSessionMember.sessionId),
			)
			.where(
				and(
					eq(recruitSessionMember.recruitId, recruitId),
					eq(recruitSession.itemId, CAREER_PREVIEW_ITEM),
					gte(recruitSession.heldOn, today),
				),
			)
	).map((row) => row.id);

async function readSessionForEmail(db: Db, sessionId: string) {
	const [session] = await db
		.select({
			item: journeyItem.name,
			heldOn: recruitSession.heldOn,
			startsAt: recruitSession.startsAt,
			place: recruitSession.place,
			meetingLink: recruitSession.meetingLink,
		})
		.from(recruitSession)
		.innerJoin(journeyItem, eq(journeyItem.id, recruitSession.itemId))
		.where(eq(recruitSession.id, sessionId))
		.limit(1);
	return session;
}

const careerPreviewName = async (db: Db) => {
	const [item] = await db
		.select({ name: journeyItem.name })
		.from(journeyItem)
		.where(eq(journeyItem.id, CAREER_PREVIEW_ITEM))
		.limit(1);
	if (item === undefined) throw new Error("career preview item not seeded");
	return item.name;
};

/**
 * the recruits' addresses. a record added by name has none, and one never signed in with is
 * unproven: anyone could have typed it at sign-up
 */
const addressesOf = (db: Db, recruitIds: string[]) =>
	recruitIds.length === 0
		? Promise.resolve([])
		: db
				.select({ recruitId: recruit.id, email: user.email })
				.from(recruit)
				.innerJoin(user, eq(user.id, recruit.userId))
				.where(
					and(inArray(recruit.id, recruitIds), eq(user.emailVerified, true)),
				);

function sessionData(
	{ env }: AuthDeps,
	session: Omit<SessionFields, "itemId"> & { item: string },
): SessionData {
	return {
		...emailBrand(env),
		item: session.item,
		heldOn: session.heldOn,
		startsAt: session.startsAt,
		place: session.place,
		meetingLink: session.meetingLink,
		link: new URL(RECRUIT_PATH, env.BETTER_AUTH_URL).toString(),
	};
}

/** sends after the response where the runtime allows it, awaited where it doesn't; never throws */
async function after(
	deps: AuthDeps,
	label: string,
	compose: () => Promise<EmailMessage[]>,
) {
	const sending = compose()
		.then((messages) =>
			Promise.all(messages.map((message) => sendEmail(deps, label, message))),
		)
		.catch((error: unknown) => {
			// sendEmail logs its own failures; this is the read before it
			console.error(`email not sent: ${label}`, error);
		});
	if (deps.waitUntil) deps.waitUntil(sending);
	else await sending;
}
