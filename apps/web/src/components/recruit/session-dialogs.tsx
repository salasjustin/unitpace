import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { shortDateLineLabel, shortDayLabel } from "@/components/agent/format";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
	RecruitSession,
	SessionChoice,
} from "@/recruit/recruit-session.server";
import { scheduleRecruitSessionInput } from "@/recruit/recruit-session-inputs";
import { CAREER_PREVIEW_ITEM_ID } from "./career-preview-item";
import { type SessionRefusal, sessionRefusal } from "./session-refusals";

const SAVE_FAILED = "That didn’t save. Try again.";
const NO_ITEM = "Pick a requirement.";
const NO_DATE = "Pick a date.";
const NOBODY = "Tick at least one recruit.";
const BAD_LINK = "Enter a link starting http:// or https://.";
const MOVE = "Move them to this session";

/** a session as the form sends it; a blank time, place or link is none */
export interface SessionDraft {
	/** a new session's own id, minted once per dialog, so a press sent twice lands one session */
	sessionId?: string;
	itemId: string;
	/** manila yyyy-mm-dd */
	heldOn: string;
	/** manila hh:mm, 24-hour, as the time box gives it */
	startsAt: string | null;
	place: string | null;
	meetingLink: string | null;
	recruitIds: string[];
}

/** a recruit the form can tick */
interface Candidate {
	recruitId: string;
	name: string;
	onApp: boolean;
	signedIn: boolean;
	/** the day of another upcoming session they are down for */
	bookedOn: string | null;
}

/** the reasons that name who was ticked, so the tick list carries them */
const AT_RECRUITS = new Set<SessionRefusal["reason"]>([
	"unknown_recruit",
	"already_done",
	"already_scheduled",
]);

const AT_ITEM = new Set<SessionRefusal["reason"]>([
	"unknown_item",
	"not_dated",
]);

type At = "item" | "time" | "where" | "recruits" | "press";

const refusedAtField = (reason: SessionRefusal["reason"]): At =>
	AT_ITEM.has(reason)
		? "item"
		: AT_RECRUITS.has(reason)
			? "recruits"
			: reason === "starts_at_required"
				? "time"
				: reason === "place_or_link_required"
					? "where"
					: "press";

type Missing = {
	item: boolean;
	date: boolean;
	time: boolean;
	where: boolean;
	link: boolean;
	recruits: boolean;
};

const NONE_MISSING: Missing = {
	item: false,
	date: false,
	time: false,
	where: false,
	link: false,
	recruits: false,
};

// the write's own wording, so a gap caught here reads as the refusal it saves a trip for
const NO_TIME = sessionRefusal({ ok: false, reason: "starts_at_required" });
const NO_WHERE = sessionRefusal({
	ok: false,
	reason: "place_or_link_required",
});

/** the write's own rule, so the box refuses exactly what the write would */
const meetingLinkRule = scheduleRecruitSessionInput.shape.meetingLink;

/**
 * one seat in a tick list. the whole row is the label, so the name is as much of a target as the
 * box; the focus ring is inset, since a full-width row inside a clipped scroller loses an outer one
 */
const tickRow = cn(
	"flex min-h-12 w-full items-center gap-3 px-3 py-2 text-ui",
	"hover:bg-muted has-[:focus-visible]:shadow-(--ring-focus-inset)",
);

const tickBox = cn("size-4.5 shrink-0 accent-primary");

const tickList = cn("min-h-24 flex-1 rounded-md shadow-(--ring-default)");

const pill = cn(
	"rounded-pill bg-secondary px-2 py-px text-tab font-semibold text-(--text-subtle)",
);

const rowMeta = cn("shrink-0 text-note text-muted-foreground");

const box = cn("h-11 w-full px-3 pointer-fine:h-10", invalidControl);

const dismiss = cn("h-10 border-input px-4.5");

const press = cn("h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)");

const byName = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name);

/**
 * who a session for the item could take: every recruit who owes it, and on an edit the session's own
 * members too, a member ticked done since still among them
 */
function candidatesFor(
	choice: SessionChoice | undefined,
	session: RecruitSession | undefined,
): Candidate[] {
	const owing: Candidate[] = (choice?.owing ?? []).map((one) => ({
		recruitId: one.recruitId,
		name: one.name,
		onApp: one.onApp,
		signedIn: one.signedIn,
		bookedOn:
			one.upcoming === null || one.upcoming.sessionId === session?.id
				? null
				: one.upcoming.heldOn,
	}));
	const listed = new Set(owing.map((one) => one.recruitId));
	const members: Candidate[] = (session?.members ?? [])
		.filter((member) => !listed.has(member.recruitId))
		.map((member) => ({
			recruitId: member.recruitId,
			name: member.name,
			onApp: true,
			signedIn: true,
			bookedOn: null,
		}));
	return [...owing, ...members].sort(byName);
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
	a.size === b.size && [...a].every((id) => b.has(id));

export interface SessionFormDialogProps {
	/** every dated requirement, each with the recruits who owe it */
	choices: SessionChoice[];
	/** the session being edited, its requirement fixed; absent schedules a new one */
	session?: RecruitSession;
	/** the draft sent; `move` takes a ticked recruit out of their other upcoming session */
	onSave: (
		draft: SessionDraft,
		move: boolean,
	) => Promise<SessionRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * a sitting of one dated requirement: its day and time, where or the link to join, and the batch of
 * recruits who owe it. a recruit already down for another upcoming sitting of it is marked with its
 * day; saving them is refused until the admin says to move them
 */
export function SessionFormDialog({
	choices,
	session,
	onSave,
	onOpenChange,
}: SessionFormDialogProps) {
	const ids = {
		item: useId(),
		itemLabel: useId(),
		date: useId(),
		time: useId(),
		place: useId(),
		link: useId(),
		recruits: useId(),
		itemError: useId(),
		dateError: useId(),
		timeError: useId(),
		whereError: useId(),
		linkError: useId(),
		recruitsError: useId(),
		pressError: useId(),
	};
	const seed = {
		itemId: session?.item.id ?? "",
		heldOn: session?.heldOn ?? "",
		startsAt: session?.startsAt ?? "",
		place: session?.place ?? "",
		meetingLink: session?.meetingLink ?? "",
		ticked: new Set(session?.members.map((member) => member.recruitId)),
	};
	const [itemId, setItemId] = useState(seed.itemId);
	const [heldOn, setHeldOn] = useState(seed.heldOn);
	const [startsAt, setStartsAt] = useState(seed.startsAt);
	const [place, setPlace] = useState(seed.place);
	const [meetingLink, setMeetingLink] = useState(seed.meetingLink);
	const [ticked, setTicked] = useState<ReadonlySet<string>>(seed.ticked);
	// the dialog mounts per open, so this is one id per open, kept by every press from it
	const [newSessionId] = useState(() =>
		session === undefined ? crypto.randomUUID() : undefined,
	);
	const [missing, setMissing] = useState<Missing>(NONE_MISSING);
	const [refusal, setRefusal] = useState<SessionRefusal | null>(null);
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const itemBox = useRef<HTMLButtonElement>(null);
	const dateBox = useRef<HTMLInputElement>(null);
	const timeBox = useRef<HTMLInputElement>(null);
	const placeBox = useRef<HTMLInputElement>(null);
	const linkBox = useRef<HTMLInputElement>(null);
	const firstTick = useRef<HTMLInputElement>(null);

	const choice = choices.find((one) => one.item.id === itemId);
	const candidates = candidatesFor(choice, session);
	const unchanged =
		session !== undefined &&
		heldOn === seed.heldOn &&
		startsAt === seed.startsAt &&
		place.trim() === seed.place &&
		meetingLink.trim() === seed.meetingLink &&
		sameSet(ticked, seed.ticked);
	const held = saving || unchanged;

	const refusedAt = (at: At) =>
		refusal === null
			? at === "press" && failed
			: refusedAtField(refusal.reason) === at;
	const itemInvalid = missing.item || refusedAt("item");
	const timeInvalid = missing.time || refusedAt("time");
	const whereInvalid = missing.where || refusedAt("where");
	const recruitsInvalid = missing.recruits || refusedAt("recruits");
	const refusalText = refusal === null ? SAVE_FAILED : sessionRefusal(refusal);

	const edited = () => {
		setRefusal(null);
		setFailed(false);
	};

	const tick = (recruitId: string, on: boolean) => {
		const next = new Set(ticked);
		if (on) next.add(recruitId);
		else next.delete(recruitId);
		setTicked(next);
		setMissing((prior) => ({ ...prior, recruits: false }));
		edited();
	};

	const save = async (move: boolean) => {
		if (held) return;
		const link = meetingLinkRule.safeParse(meetingLink);
		const careerPreview = itemId === CAREER_PREVIEW_ITEM_ID;
		const gaps: Missing = {
			item: itemId === "",
			date: heldOn === "",
			time: careerPreview && startsAt === "",
			where: careerPreview && place.trim() === "" && meetingLink.trim() === "",
			link: !link.success,
			recruits: ticked.size === 0,
		};
		const first = gaps.item
			? itemBox
			: gaps.date
				? dateBox
				: gaps.time
					? timeBox
					: gaps.where
						? placeBox
						: gaps.link
							? linkBox
							: gaps.recruits
								? firstTick
								: null;
		if (first !== null) {
			// committed first, so each field is marked and described as focus lands on the first
			flushSync(() => setMissing(gaps));
			first.current?.focus();
			return;
		}
		setSaving(true);
		edited();
		try {
			const answer = await onSave(
				{
					sessionId: newSessionId,
					itemId,
					heldOn,
					startsAt: startsAt === "" ? null : startsAt,
					place: place.trim() === "" ? null : place.trim(),
					meetingLink: link.data ?? null,
					recruitIds: candidates
						.map((one) => one.recruitId)
						.filter((recruitId) => ticked.has(recruitId)),
				},
				move,
			);
			if (answer === null) {
				// an edit shows on its own row; a new session reports where it landed
				if (session === undefined)
					toast.success(`Session scheduled for ${shortDateLineLabel(heldOn)}.`);
				onOpenChange(false);
				return;
			}
			flushSync(() => setRefusal(answer));
			const at = refusedAtField(answer.reason);
			if (at === "time") timeBox.current?.focus();
			if (at === "where") placeBox.current?.focus();
		} catch {
			setFailed(true);
		} finally {
			setSaving(false);
		}
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		void save(false);
	};

	const title = session ? "Edit this session" : "Schedule a session";

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="flex max-h-(--dialog-max-h) flex-col gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">{title}</span>
					</DialogTitle>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col gap-4.5"
					noValidate
					onSubmit={submit}
				>
					{/* the one region that scrolls when the fields outgrow a phone, the footer held below
					    it; a step of padding, taken back by the margin, keeps a focused box's ring unclipped */}
					<div className="-m-1 flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-1">
						<div className="flex shrink-0 flex-col gap-1.5">
							<span className="text-label" id={ids.itemLabel}>
								Requirement
							</span>
							{session ? (
								<p className="text-ui">{session.item.name}</p>
							) : (
								<Select
									onValueChange={(next) => {
										setItemId(next);
										// who owes one requirement is not who owes the next
										setTicked(new Set());
										setMissing((prior) => ({
											...prior,
											item: false,
											time: false,
											where: false,
										}));
										edited();
									}}
									value={itemId}
								>
									{/* the trail names the question and then the answer: aria-labelledby replaces
								    the trigger content, so it points back at itself to keep it */}
									<SelectTrigger
										aria-describedby={itemInvalid ? ids.itemError : undefined}
										aria-invalid={itemInvalid || undefined}
										aria-labelledby={`${ids.itemLabel} ${ids.item}`}
										className="w-full px-3 data-[size=default]:h-11 pointer-fine:data-[size=default]:h-10"
										id={ids.item}
										ref={itemBox}
									>
										<SelectValue placeholder="Pick one" />
									</SelectTrigger>
									<SelectContent>
										{choices.map((one) => (
											<SelectItem key={one.item.id} value={one.item.id}>
												{one.item.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
							{itemInvalid ? (
								<FieldMessage id={ids.itemError}>
									{missing.item ? NO_ITEM : refusalText}
								</FieldMessage>
							) : null}
						</div>

						{/* stacked on a phone: two boxes share 375px badly */}
						<div className="grid shrink-0 gap-4.5 sm:grid-cols-2">
							<div className="flex flex-col gap-1.5">
								<label className="text-label" htmlFor={ids.date}>
									Date
								</label>
								<Input
									aria-describedby={missing.date ? ids.dateError : undefined}
									aria-invalid={missing.date || undefined}
									className={box}
									id={ids.date}
									onChange={(event) => {
										setHeldOn(event.target.value);
										setMissing((prior) => ({ ...prior, date: false }));
										edited();
									}}
									ref={dateBox}
									type="date"
									value={heldOn}
								/>
								{missing.date ? (
									<FieldMessage id={ids.dateError}>{NO_DATE}</FieldMessage>
								) : null}
							</div>
							<div className="flex flex-col gap-1.5">
								<label className="text-label" htmlFor={ids.time}>
									Start time
								</label>
								{/* the box gives a 24-hour hh:mm whatever clock the browser draws */}
								<Input
									aria-describedby={timeInvalid ? ids.timeError : undefined}
									aria-invalid={timeInvalid || undefined}
									className={box}
									id={ids.time}
									onChange={(event) => {
										setStartsAt(event.target.value);
										setMissing((prior) => ({ ...prior, time: false }));
										edited();
									}}
									ref={timeBox}
									type="time"
									value={startsAt}
								/>
								{timeInvalid ? (
									<FieldMessage id={ids.timeError}>
										{missing.time ? NO_TIME : refusalText}
									</FieldMessage>
								) : null}
							</div>
						</div>

						<div className="flex shrink-0 flex-col gap-1.5">
							<div className="grid gap-4.5 sm:grid-cols-2">
								<div className="flex flex-col gap-1.5">
									<label className="text-label" htmlFor={ids.place}>
										Place
									</label>
									<Input
										aria-describedby={whereInvalid ? ids.whereError : undefined}
										aria-invalid={whereInvalid || undefined}
										autoComplete="off"
										className={box}
										id={ids.place}
										maxLength={80}
										onChange={(event) => {
											setPlace(event.target.value);
											setMissing((prior) => ({ ...prior, where: false }));
											edited();
										}}
										ref={placeBox}
										value={place}
									/>
								</div>
								<div className="flex flex-col gap-1.5">
									<label className="text-label" htmlFor={ids.link}>
										Meeting link
									</label>
									<Input
										aria-describedby={
											missing.link
												? ids.linkError
												: whereInvalid
													? ids.whereError
													: undefined
										}
										aria-invalid={missing.link || whereInvalid || undefined}
										autoComplete="off"
										className={box}
										id={ids.link}
										inputMode="url"
										maxLength={500}
										onChange={(event) => {
											setMeetingLink(event.target.value);
											setMissing((prior) => ({
												...prior,
												where: false,
												link: false,
											}));
											edited();
										}}
										ref={linkBox}
										type="url"
										value={meetingLink}
									/>
									{missing.link ? (
										<FieldMessage id={ids.linkError}>{BAD_LINK}</FieldMessage>
									) : null}
								</div>
							</div>
							{whereInvalid ? (
								<FieldMessage id={ids.whereError}>
									{missing.where ? NO_WHERE : refusalText}
								</FieldMessage>
							) : null}
						</div>

						<div className="flex min-h-0 flex-1 flex-col gap-1.5">
							<div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
								<span className="text-label" id={ids.recruits}>
									Recruits
								</span>
								{/* mounted already holding a count, so what speaks is a change to it */}
								<span
									className="text-caption font-regular text-muted-foreground"
									role="status"
								>
									{ticked.size} ticked
								</span>
							</div>
							{choice === undefined && session === undefined ? (
								<p className="text-note text-muted-foreground">
									Pick a requirement to see who owes it.
								</p>
							) : candidates.length === 0 ? (
								<p className="text-note text-muted-foreground">
									Nobody owes this requirement right now.
								</p>
							) : (
								<ScrollFade
									aria-describedby={
										recruitsInvalid ? ids.recruitsError : undefined
									}
									aria-labelledby={ids.recruits}
									className={tickList}
									role="group"
								>
									{candidates.map((one, at) => (
										<label
											className={cn(
												tickRow,
												"not-last:shadow-(--divider-bottom)",
											)}
											key={one.recruitId}
										>
											<input
												checked={ticked.has(one.recruitId)}
												className={tickBox}
												onChange={(event) =>
													tick(one.recruitId, event.target.checked)
												}
												ref={at === 0 ? firstTick : undefined}
												type="checkbox"
											/>
											<span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
												{one.name}
												{one.onApp ? (
													one.signedIn ? null : (
														<span className={pill}>hasn’t signed in yet</span>
													)
												) : (
													<span className={pill}>not on the app</span>
												)}
											</span>
											{one.bookedOn === null ? null : (
												<span className={rowMeta}>
													down for {shortDateLineLabel(one.bookedOn)}
												</span>
											)}
										</label>
									))}
								</ScrollFade>
							)}
							{recruitsInvalid ? (
								<div className="flex shrink-0 flex-col items-start gap-2">
									<FieldMessage id={ids.recruitsError}>
										{missing.recruits ? NOBODY : refusalText}
									</FieldMessage>
									{refusal?.reason === "already_scheduled" ? (
										<Button
											aria-busy={saving}
											aria-disabled={saving}
											className={cn(
												dismiss,
												"aria-disabled:opacity-(--overlay-disabled)",
											)}
											onClick={() => void save(true)}
											type="button"
											variant="outline"
										>
											{MOVE}
										</Button>
									) : null}
								</div>
							) : null}
						</div>
					</div>

					{refusedAt("press") ? (
						<FieldMessage id={ids.pressError}>{refusalText}</FieldMessage>
					) : null}

					<DialogFooter className="shrink-0 flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button className={dismiss} type="button" variant="outline">
								Cancel
							</Button>
						</DialogClose>
						<Button
							aria-busy={saving}
							aria-describedby={refusedAt("press") ? ids.pressError : undefined}
							aria-disabled={held}
							className={press}
							type="submit"
						>
							{saving
								? session
									? "Saving…"
									: "Scheduling…"
								: session
									? "Save"
									: "Schedule"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export interface AttendanceDialogProps {
	session: RecruitSession;
	/** the members ticked as having come, those marked before among them */
	onSave: (attended: string[]) => Promise<SessionRefusal | null>;
	onOpenChange: (open: boolean) => void;
}

/**
 * who came to a sitting held today or before. each one ticked has the requirement marked done on the
 * sitting day; one marked before stays ticked, since unticking is the recruit page's to do
 */
export function AttendanceDialog({
	session,
	onSave,
	onOpenChange,
}: AttendanceDialogProps) {
	const listId = useId();
	const errorId = useId();
	const marked = new Set(
		session.members
			.filter((member) => member.attended)
			.map((member) => member.recruitId),
	);
	const [ticked, setTicked] = useState<ReadonlySet<string>>(marked);
	const [refusal, setRefusal] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const held = saving || sameSet(ticked, marked);

	const tick = (recruitId: string, on: boolean) => {
		const next = new Set(ticked);
		if (on) next.add(recruitId);
		else next.delete(recruitId);
		setTicked(next);
		setRefusal(null);
	};

	const save = async () => {
		if (held) return;
		setSaving(true);
		setRefusal(null);
		try {
			const answer = await onSave(
				session.members
					.map((member) => member.recruitId)
					.filter((recruitId) => ticked.has(recruitId)),
			);
			if (answer === null) {
				onOpenChange(false);
				return;
			}
			setRefusal(sessionRefusal(answer));
		} catch {
			setRefusal(SAVE_FAILED);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="flex max-h-(--dialog-max-h) flex-col gap-4.5 sm:max-w-(--dialog-w)">
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Mark attendance</span>
					</DialogTitle>
					<DialogDescription>
						<span className="text-subtle text-(--slate-600)">
							Each recruit ticked has {session.item.name} marked done on{" "}
							{shortDayLabel(session.heldOn)}.
						</span>
					</DialogDescription>
				</DialogHeader>
				<div className="flex min-h-0 flex-1 flex-col gap-1.5">
					<span className="shrink-0 text-label" id={listId}>
						Who came
					</span>
					<ScrollFade
						aria-labelledby={listId}
						className={tickList}
						role="group"
					>
						{session.members.map((member) => (
							<label
								className={cn(tickRow, "not-last:shadow-(--divider-bottom)")}
								key={member.recruitId}
							>
								<input
									checked={ticked.has(member.recruitId)}
									className={tickBox}
									disabled={member.attended}
									onChange={(event) =>
										tick(member.recruitId, event.target.checked)
									}
									type="checkbox"
								/>
								<span className="min-w-0 flex-1">{member.name}</span>
								{member.attended ? (
									<span className={rowMeta}>marked</span>
								) : null}
							</label>
						))}
					</ScrollFade>
				</div>
				<DialogFooter className="shrink-0 flex-row items-center justify-end pt-1">
					<DialogClose asChild>
						<Button className={dismiss} type="button" variant="outline">
							Cancel
						</Button>
					</DialogClose>
					<Button
						aria-busy={saving}
						aria-describedby={refusal ? errorId : undefined}
						aria-disabled={held}
						className={press}
						onClick={save}
						type="button"
					>
						{saving ? "Saving…" : "Save"}
					</Button>
				</DialogFooter>
				{refusal ? <FieldMessage id={errorId}>{refusal}</FieldMessage> : null}
			</DialogContent>
		</Dialog>
	);
}
