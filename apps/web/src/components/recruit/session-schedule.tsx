import { type ReactNode, useId, useState } from "react";
import type * as z from "zod";
import { clockLabel, eventDayLabel } from "@/components/agent/format";
import { dangerGhost } from "@/components/danger-press";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/um/confirm-dialog";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type {
	CancelRecruitSessionResult,
	EditRecruitSessionResult,
	MarkSessionAttendanceResult,
	RecruitSession,
	RecruitSessions,
	ScheduleRecruitSessionResult,
} from "@/recruit/recruit-session.server";
import type {
	cancelRecruitSessionInput,
	editRecruitSessionInput,
	markSessionAttendanceInput,
	scheduleRecruitSessionInput,
} from "@/recruit/recruit-session-inputs";
import { MeetingLink } from "./meeting-link";
import { AttendanceDialog, SessionFormDialog } from "./session-dialogs";
import { type SessionRefusal, sessionRefusal } from "./session-refusals";

export interface SessionScheduleProps {
	/** what is coming up, what was just held, and what a session can be scheduled for */
	sessions: RecruitSessions;
	/** manila yyyy-mm-dd: a session on it is both editable and markable */
	today: string;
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
	className?: string;
}

type Opened =
	| { kind: "schedule" }
	| { kind: "edit"; session: RecruitSession }
	| { kind: "cancel"; session: RecruitSession }
	| { kind: "attendance"; session: RecruitSession };

/** the refusal, or null once the write went through */
const refusalIn = (
	result: { ok: true } | SessionRefusal,
): SessionRefusal | null => (result.ok ? null : result);

/**
 * the sittings of the journey dated requirements: the admin schedules one for a batch of recruits,
 * edits or cancels it before the day, and marks who came on the day or after
 */
export function SessionSchedule({
	sessions,
	today,
	onSchedule,
	onEdit,
	onCancel,
	onMarkAttendance,
	className,
}: SessionScheduleProps) {
	const [opened, setOpened] = useState<Opened | null>(null);
	useFocusReturn(opened !== null);
	const close = () => setOpened(null);
	const row = (session: RecruitSession) => (
		<SessionRow
			key={session.id}
			onAttendance={() => setOpened({ kind: "attendance", session })}
			onCancel={() => setOpened({ kind: "cancel", session })}
			onEdit={() => setOpened({ kind: "edit", session })}
			session={session}
			today={today}
		/>
	);

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<SessionSection
				action={
					<Button
						className="h-11 px-4 pointer-fine:h-10"
						onClick={() => setOpened({ kind: "schedule" })}
						type="button"
					>
						Schedule a session
					</Button>
				}
				empty="No sessions coming up."
				title="Upcoming"
			>
				{sessions.upcoming.map(row)}
			</SessionSection>

			<SessionSection empty="No sessions held yet." title="Past">
				{sessions.past.map(row)}
			</SessionSection>

			{opened?.kind === "schedule" ? (
				<SessionFormDialog
					choices={sessions.choices}
					onOpenChange={close}
					onSave={async (draft, move) =>
						refusalIn(await onSchedule(move ? { ...draft, move } : draft))
					}
				/>
			) : null}

			{opened?.kind === "edit" ? (
				<SessionFormDialog
					choices={sessions.choices}
					onOpenChange={close}
					onSave={async (
						{ heldOn, startsAt, place, meetingLink, recruitIds },
						move,
					) =>
						refusalIn(
							await onEdit({
								sessionId: opened.session.id,
								heldOn,
								startsAt,
								place,
								meetingLink,
								recruitIds,
								...(move && { move }),
							}),
						)
					}
					session={opened.session}
				/>
			) : null}

			{opened?.kind === "cancel" ? (
				<ConfirmDialog
					confirmLabel="Cancel session"
					confirmingLabel="Cancelling…"
					description={cancelCost(opened.session, today)}
					cancelLabel="Keep it"
					onAct={async () => {
						const refusal = refusalIn(
							await onCancel({ sessionId: opened.session.id }),
						);
						return refusal === null ? null : sessionRefusal(refusal);
					}}
					onOpenChange={close}
					title="Cancel this session?"
				/>
			) : null}

			{opened?.kind === "attendance" ? (
				<AttendanceDialog
					onOpenChange={close}
					onSave={async (attended) =>
						refusalIn(
							await onMarkAttendance({
								sessionId: opened.session.id,
								attended,
							}),
						)
					}
					session={opened.session}
				/>
			) : null}
		</div>
	);
}

const recruitCount = (count: number) =>
	count === 1 ? "1 recruit" : `${count} recruits`;

/** what the cancel takes away, against the session it is pressed on */
function cancelCost(session: RecruitSession, today: string): string {
	const day = eventDayLabel(session.heldOn, today);
	return `${session.item.name} on ${day} goes, and ${recruitCount(session.members.length)} with it. Nothing they have done changes.`;
}

function SessionSection({
	title,
	empty,
	action,
	children,
}: {
	title: string;
	/** the one quiet line a section with no sessions carries */
	empty: string;
	action?: ReactNode;
	children: ReactNode[];
}) {
	const headingId = useId();
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2
					className="flex min-h-11 items-center font-display text-large"
					id={headingId}
				>
					{title}
				</h2>
				{action}
			</div>
			<section
				aria-labelledby={headingId}
				className="overflow-hidden rounded-lg bg-card frame"
			>
				{children.length === 0 ? (
					<p className="px-4 py-3.5 text-note text-muted-foreground">{empty}</p>
				) : (
					<ul aria-labelledby={headingId}>{children}</ul>
				)}
			</section>
		</div>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// 44px on a finger, 32px on a mouse
const rowPress = cn("h-11 px-2.5 pointer-fine:h-8");

function SessionRow({
	session,
	today,
	onEdit,
	onCancel,
	onAttendance,
}: {
	session: RecruitSession;
	today: string;
	onEdit: () => void;
	onCancel: () => void;
	onAttendance: () => void;
}) {
	const day = eventDayLabel(session.heldOn, today);
	const upcoming = session.heldOn >= today;
	const held = session.heldOn <= today;
	// no write marks a session as marked, so a day still running reads unmarked until someone came
	const attendanceShown =
		session.heldOn < today || session.members.some((member) => member.attended);
	const named = `${session.item.name}, ${day}`;

	return (
		<li className="flex flex-wrap items-start gap-x-3 gap-y-2.5 px-4 py-3.5 not-last:shadow-(--divider-bottom)">
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<h3 className="text-ui font-semibold">{session.item.name}</h3>
				<p className="flex flex-wrap items-baseline gap-x-2.5 text-note text-(--text-subtle)">
					<span>
						<time dateTime={session.heldOn}>{day}</time>
						{session.startsAt === null ? null : (
							<>, {clockLabel(session.startsAt)}</>
						)}
					</span>
					{session.place === null ? null : (
						<>
							<span className="sr-only">,</span>{" "}
							<span className="text-muted-foreground">{session.place}</span>
						</>
					)}
				</p>
				{session.meetingLink === null ? null : (
					<MeetingLink
						className="text-note"
						href={session.meetingLink}
						standalone
					/>
				)}
			</div>

			<div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-0.5 max-md:basis-full">
				{upcoming ? (
					<>
						<Button
							aria-label={`Edit ${named}`}
							className={rowPress}
							onClick={onEdit}
							type="button"
							variant="ghost"
						>
							Edit
						</Button>
						<Button
							aria-label={`Cancel session ${named}`}
							className={cn(rowPress, dangerGhost)}
							onClick={onCancel}
							type="button"
							variant="destructive"
						>
							Cancel session
						</Button>
					</>
				) : null}
				{held ? (
					<Button
						aria-label={`Mark attendance ${named}`}
						className={cn(rowPress, "border-input")}
						onClick={onAttendance}
						type="button"
						variant="outline"
					>
						Mark attendance
					</Button>
				) : null}
			</div>

			<ul
				aria-label={`Recruits in ${named}`}
				className="flex basis-full flex-wrap gap-x-4 gap-y-1 text-note"
			>
				{session.members.map((member) => (
					<li className="flex items-baseline gap-1.5" key={member.recruitId}>
						{member.name}
						{attendanceShown ? (
							member.attended ? (
								<span className="text-met">attended</span>
							) : (
								<span className="text-muted-foreground">didn’t attend</span>
							)
						) : null}
					</li>
				))}
			</ul>
		</li>
	);
}
