import {
	CheckIcon,
	ChevronDownIcon,
	ExternalLinkIcon,
	LockIcon,
} from "lucide-react";
import {
	type ChangeEvent,
	type ReactElement,
	type ReactNode,
	useId,
	useRef,
	useState,
} from "react";
import type * as z from "zod";
import { agentCodeInput } from "@/activity/activity-inputs";
import { EXAM_ROUTES, type ExamRoute } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import {
	clockLabel,
	longDayLabel,
	shortDayLabel,
} from "@/components/agent/format";
import { dangerOutline } from "@/components/danger-press";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { useSaveConfirmation } from "@/components/form/save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/um/confirm-dialog";
import { CrumbTrail } from "@/components/um/crumb-trail";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type {
	LinkRecruitResult,
	RemoveRecruitResult,
	SameAsChoice,
} from "@/recruit/off-app.server";
import type {
	ItemSession,
	RecruitJourneyGroup,
	RecruitJourneyItem,
	RecruitPage,
	SetRecruitAgentCodeResult,
	SetRecruitExamRouteResult,
	TickRecruitItemResult,
	UntickRecruitItemResult,
} from "@/recruit/recruit-record.server";
import type {
	setRecruitAgentCodeInput,
	setRecruitExamRouteInput,
	tickRecruitItemInput,
	untickRecruitItemInput,
} from "@/recruit/recruit-record-inputs";
import { MakeAgent, type MakeAgentProps } from "./make-agent";
import { MeetingLink } from "./meeting-link";
import { StandingPill } from "./recruit-list";
import {
	linkRecruitRefusal,
	NOT_CODED_YET,
	type RecruitRefusal,
	recruitRefusal,
	removeRecruitRefusal,
	SAVE_FAILED,
} from "./recruit-refusals";
import { careerPreviewVia } from "./recruit-status";

export interface RecruitDetailProps {
	recruit: RecruitPage;
	/** manila yyyy-mm-dd: no date after it is taken */
	today: string;
	/** the way back to the list: the caller's own link element, so this stays router-free */
	backLink: ReactElement;
	/** each answers with its outcome, and re-reads the page before answering once it lands */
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
	onMakeAgent: MakeAgentProps["onMakeAgent"];
	/** the records added by hand this sign-up could be the same person as; none on a record added by hand */
	sameAs: SameAsChoice[];
	/** a record added by hand, while it holds no step done; once it lands the page is gone, so the caller leaves it */
	onRemove: (entry: { recruitId: string }) => Promise<RemoveRecruitResult>;
	/** folds a record added by hand into this sign-up, and re-reads the page before answering once it lands */
	onLink: (entry: {
		signUpId: string;
		offAppId: string;
	}) => Promise<LinkRecruitResult>;
	className?: string;
}

type Writes = Pick<
	RecruitDetailProps,
	"onTick" | "onUntick" | "onSetRoute" | "onSetAgentCode"
>;

const routeName = new Map<ExamRoute, string>(
	EXAM_ROUTES.map((route) => [route.id, route.name]),
);

/** an item held to routes other than the recruit's: shown, never owed */
const isOffRoute = (item: RecruitJourneyItem, route: ExamRoute | null) =>
	route !== null && item.routes.length > 0 && !item.routes.includes(route);

const VIA: Record<RecruitPage["via"], string> = {
	link: "via their link",
	qr: "via their QR",
	added: "added by hand",
};

/**
 * a recruit's journey as the admin and the um keep it: who they are, then the funnel's eight
 * groups, the done ones folded and the one they are on open. every item shows, the ones held to
 * another route marked and left out of the count
 */
export function RecruitDetail({
	recruit,
	today,
	backLink,
	onTick,
	onUntick,
	onSetRoute,
	onSetAgentCode,
	onMakeAgent,
	sameAs,
	onRemove,
	onLink,
	className,
}: RecruitDetailProps) {
	const current = recruit.currentGroup;
	const [open, setOpen] = useState(() => openOn(current));
	// a tick that finishes a group moves the recruit on: the next group opens beside the one the
	// admin is still standing in, which stays open so the press they made keeps its focus
	const [openedFor, setOpenedFor] = useState(current);
	if (openedFor !== current) {
		setOpenedFor(current);
		if (current !== "done") setOpen((prior) => new Set(prior).add(current));
	}
	const allOpen = recruit.groups.every((group) => open.has(group.id));
	const currentAt = recruit.groups.findIndex((group) => group.id === current);
	const writes = { onTick, onUntick, onSetRoute, onSetAgentCode };

	return (
		<article
			className={cn(
				"flex max-w-(--recruit-page-w) flex-col gap-7 rounded-lg bg-card p-5 shadow-(--ring-default) md:p-8 md:pb-10",
				className,
			)}
		>
			<Identity
				backLink={backLink}
				onLink={onLink}
				onMakeAgent={onMakeAgent}
				onRemove={onRemove}
				recruit={recruit}
				sameAs={sameAs}
			/>

			<div className="flex flex-col gap-1">
				<div className="flex items-center justify-between gap-3">
					<p className="text-ui text-(--text-subtle)">
						{recruit.done} of {recruit.total} done
					</p>
					<Button
						className="h-11 border-input px-3.5 pointer-fine:h-9"
						onClick={() =>
							setOpen(allOpen ? openOn(current) : openOn(...allIds(recruit)))
						}
						type="button"
						variant="outline"
					>
						{allOpen ? "Fold" : "Open all"}
					</Button>
				</div>

				<div className="flex flex-col">
					{recruit.groups.map((group, index) => (
						<GroupSection
							group={group}
							isOpen={open.has(group.id)}
							key={group.id}
							later={currentAt !== -1 && index > currentAt}
							onToggle={() =>
								setOpen((prior) => {
									const next = new Set(prior);
									if (!next.delete(group.id)) next.add(group.id);
									return next;
								})
							}
							recruit={recruit}
							today={today}
							writes={writes}
						/>
					))}
				</div>
			</div>
		</article>
	);
}

const openOn = (...groups: (RecruitmentGroup | "done")[]) =>
	new Set(groups.filter((group) => group !== "done"));

const allIds = (recruit: RecruitPage) =>
	recruit.groups.map((group) => group.id);

function Identity({
	recruit,
	backLink,
	onMakeAgent,
	sameAs,
	onRemove,
	onLink,
}: Pick<
	RecruitDetailProps,
	"recruit" | "backLink" | "onMakeAgent" | "sameAs" | "onRemove" | "onLink"
>) {
	const firstName = recruit.name.split(" ")[0] ?? recruit.name;
	const removable =
		!recruit.onApp &&
		recruit.groups.every((group) => group.items.every((item) => !item.done));
	return (
		<div className="flex flex-col gap-1.5">
			<CrumbTrail back={backLink} current={recruit.name} heading={false} />
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				{/* the page keeps its own heading beside the crumb: the pill and facts hang off it */}
				<h1 className="font-display text-h3 md:text-h2">{recruit.name}</h1>
				<StandingPill recruit={recruit} />
			</div>
			<dl className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-2">
				{recruit.email === null ? null : (
					<Fact label="Email">{recruit.email}</Fact>
				)}
				<Fact label="Invited by">
					{recruit.invitedBy.name}{" "}
					<span className="font-mono text-(--text-subtle)">
						{recruit.invitedBy.agentCode}
					</span>
					<span className="block text-note text-muted-foreground">
						{VIA[recruit.via]}
					</span>
				</Fact>
				<Fact label={recruit.via === "added" ? "Added" : "Signed up"}>
					<time dateTime={recruit.signedUpOn}>
						{longDayLabel(recruit.signedUpOn)}
					</time>
				</Fact>
				{recruit.facebook === null ? null : (
					<Fact label="Facebook">
						<a
							className="inline-flex max-w-full items-center gap-1.5 break-all"
							href={facebookUrl(recruit.facebook)}
							rel="noopener noreferrer"
							target="_blank"
						>
							{recruit.facebook}{" "}
							<ExternalLinkIcon
								aria-hidden="true"
								className="size-3 shrink-0"
							/>
							<span className="sr-only">(opens in a new tab)</span>
						</a>
					</Fact>
				)}
			</dl>
			<MakeAgent className="mt-3" onMakeAgent={onMakeAgent} recruit={recruit} />
			{recruit.onApp && sameAs.length > 0 && !careerPreviewDone(recruit) ? (
				<SameAsPicker choices={sameAs} onLink={onLink} recruit={recruit} />
			) : null}
			{removable ? <RemovePress onRemove={onRemove} recruit={recruit} /> : null}
			{recruit.onApp ? (
				<p className="mt-3 text-ui font-regular text-(--text-subtle)">
					Ticking a step emails {firstName} what’s next.
				</p>
			) : null}
		</div>
	);
}

/** a sign-up is linked while new: once past the career preview, the record is the one in use */
const careerPreviewDone = (recruit: RecruitPage) =>
	recruit.groups
		.find((group) => group.id === "career-preview")
		?.items.some((item) => item.done) ?? false;

/** a record added by hand by mistake, gone once confirmed; one with a step done stays */
function RemovePress({
	recruit,
	onRemove,
}: {
	recruit: RecruitPage;
	onRemove: RecruitDetailProps["onRemove"];
}) {
	const [confirming, setConfirming] = useState(false);
	useFocusReturn(confirming);
	return (
		<div className="mt-3">
			<Button
				className={cn("h-11 px-3.5 pointer-fine:h-9", dangerOutline)}
				onClick={() => setConfirming(true)}
				type="button"
				variant="outline"
			>
				Remove
			</Button>
			{confirming ? (
				<ConfirmDialog
					confirmLabel="Remove"
					confirmingLabel="Removing…"
					description={`Takes ${recruit.name} off the recruits list, and out of any session they’re down for.`}
					onAct={async () => {
						const outcome = await onRemove({ recruitId: recruit.id });
						return outcome.ok ? null : removeRecruitRefusal(outcome);
					}}
					onOpenChange={setConfirming}
					title={`Remove ${recruit.name}?`}
				/>
			) : null}
		</div>
	);
}

/**
 * a sign-up who is someone the unit already added by hand: picking the record folds it into this
 * one, its steps and sessions with it
 */
function SameAsPicker({
	recruit,
	choices,
	onLink,
}: {
	recruit: RecruitPage;
	choices: SameAsChoice[];
	onLink: RecruitDetailProps["onLink"];
}) {
	const labelId = useId();
	// a pick waits for the list to close and hand focus back to its trigger: a confirm opened on the
	// pick itself is dismissed by that focus move, or pressed by the keystroke that picked
	const [chosen, setChosen] = useState<SameAsChoice | null>(null);
	const [picked, setPicked] = useState<SameAsChoice | null>(null);
	useFocusReturn(picked !== null);
	return (
		<div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
			<span className="text-ui" id={labelId}>
				Same person as…
			</span>
			<Select
				onValueChange={(id) => {
					// radix answers "" when the value moves to an item it has not rendered
					if (id === "") return;
					setChosen(choices.find((choice) => choice.id === id) ?? null);
				}}
				// the pick is held only until its confirm closes, either way
				value={(chosen ?? picked)?.id ?? ""}
			>
				<SelectTrigger
					aria-labelledby={labelId}
					className="data-[size=default]:h-11 pointer-fine:data-[size=default]:h-9"
					onFocus={() => {
						if (chosen === null) return;
						setPicked(chosen);
						setChosen(null);
					}}
				>
					<SelectValue placeholder="Pick a record" />
				</SelectTrigger>
				<SelectContent aria-labelledby={labelId}>
					<SelectGroup>
						{choices.map((choice) => (
							<SelectItem key={choice.id} value={choice.id}>
								{choice.name}{" "}
								<span className="text-muted-foreground">
									added {shortDayLabel(choice.signedUpOn)}
								</span>
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>
			{picked === null ? null : (
				<ConfirmDialog
					confirmLabel="Link"
					confirmingLabel="Linking…"
					description={`Every step and session on ${picked.name}, added ${shortDayLabel(picked.signedUpOn)}, carries over to ${recruit.name}, and the record added by hand goes.`}
					onAct={async () => {
						const outcome = await onLink({
							signUpId: recruit.id,
							offAppId: picked.id,
						});
						return outcome.ok ? null : linkRecruitRefusal(outcome);
					}}
					onOpenChange={(open) => {
						if (!open) setPicked(null);
					}}
					title={`Same person as ${picked.name}?`}
					tone="plain"
				/>
			)}
		</div>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-col gap-0.5">
			<dt className="text-note font-medium text-muted-foreground">{label}</dt>
			<dd className="text-subtle">{children}</dd>
		</div>
	);
}

/**
 * the recruit typed a profile address or a bare handle. whatever was typed, the link is an http(s)
 * one, so nothing typed there can become a script link
 */
export function facebookUrl(typed: string): string {
	const trimmed = typed.trim();
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	if (/^(www\.|m\.)?facebook\.com\//i.test(trimmed))
		return `https://${trimmed}`;
	return `https://www.facebook.com/${encodeURIComponent(trimmed.replace(/^@/, ""))}`;
}

function GroupSection({
	group,
	recruit,
	today,
	isOpen,
	later,
	onToggle,
	writes,
}: {
	group: RecruitJourneyGroup;
	recruit: RecruitPage;
	today: string;
	isOpen: boolean;
	/** past the group the recruit is on: drawn quieter */
	later: boolean;
	onToggle: () => void;
	writes: Writes;
}) {
	const panelId = useId();
	const owed = group.items.filter(
		(item) => !isOffRoute(item, recruit.examRoute),
	);
	const doneCount = owed.filter((item) => item.done).length;
	const full = owed.length > 0 && doneCount === owed.length;
	const lastOn = owed
		.map((item) => item.progress?.doneOn)
		.filter((day) => day !== undefined)
		.sort()
		.at(-1);
	const meta = full
		? lastOn === undefined
			? "done"
			: `done ${shortDayLabel(lastOn)}`
		: `${doneCount} of ${owed.length}`;

	return (
		<section className="flex flex-col not-last:shadow-(--divider-bottom)">
			<h2>
				<button
					aria-controls={isOpen ? panelId : undefined}
					aria-expanded={isOpen}
					className="flex min-h-12 w-full items-center gap-3.5 rounded-md text-left outline-none focus-visible:shadow-(--ring-focus)"
					onClick={onToggle}
					type="button"
				>
					{/* the meta beside the name says done in words; the mark is the same fact drawn */}
					<span aria-hidden="true" className="flex w-5 shrink-0 justify-center">
						{full ? (
							<span className="grid size-4 place-items-center rounded-full bg-met text-white">
								<CheckIcon
									aria-hidden="true"
									className="size-2.5"
									strokeWidth={3}
								/>
							</span>
						) : (
							<span className="size-4 rounded-full shadow-(--ring-strong)" />
						)}
					</span>
					<span
						className={cn(
							"min-w-0 flex-1 text-row-title",
							later && "text-muted-foreground",
						)}
					>
						{group.name}
					</span>
					<span className="shrink-0 text-note text-muted-foreground">
						<span className="sr-only">,</span> {meta}
					</span>
					<ChevronDownIcon
						aria-hidden="true"
						className={cn(
							"size-4 shrink-0 text-muted-foreground",
							isOpen && "rotate-180",
						)}
					/>
				</button>
			</h2>

			{isOpen ? (
				<div className="flex flex-col gap-2 pb-4" id={panelId}>
					{group.id === "exam" ? (
						<RoutePicker onSetRoute={writes.onSetRoute} recruit={recruit} />
					) : null}
					{group.items.length === 0 ? (
						<p className="py-2 text-note text-muted-foreground">
							No requirements in this group.
						</p>
					) : (
						<ul aria-label={group.name}>
							{group.items.map((item) => (
								<ItemRow
									item={item}
									key={item.id}
									recruit={recruit}
									today={today}
									writes={writes}
								/>
							))}
						</ul>
					)}
					{group.id === "coding" &&
					!recruit.isAgent &&
					recruit.codedOn === null ? (
						<p className="text-note text-muted-foreground">{NOT_CODED_YET}</p>
					) : null}
				</div>
			) : null}
		</section>
	);
}

/** one write a control makes: held while in flight, its refusal worded beside it */
function useWrite() {
	const [pending, setPending] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const run = async (
		send: () => Promise<{ ok: true } | RecruitRefusal>,
	): Promise<boolean> => {
		setPending(true);
		setRefusal(null);
		try {
			const result = await send();
			if (result.ok) return true;
			setRefusal(recruitRefusal(result));
			return false;
		} catch {
			setRefusal(SAVE_FAILED);
			return false;
		} finally {
			setPending(false);
		}
	};
	return { pending, refusal, setRefusal, run };
}

const NO_ROUTE = "none";

function RoutePicker({
	recruit,
	onSetRoute,
}: {
	recruit: RecruitPage;
	onSetRoute: Writes["onSetRoute"];
}) {
	const labelId = useId();
	const refusalId = useId();
	const { pending, refusal, run } = useWrite();
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
				<span className="text-ui" id={labelId}>
					Exam route
				</span>
				<Select
					onValueChange={(picked) => {
						if (pending) return;
						const route = picked === NO_ROUTE ? null : (picked as ExamRoute);
						void run(() => onSetRoute({ recruitId: recruit.id, route }));
					}}
					// an empty value shows the placeholder: no route is named yet
					value={recruit.examRoute ?? ""}
				>
					<SelectTrigger
						aria-busy={pending}
						aria-describedby={refusal === null ? undefined : refusalId}
						aria-labelledby={labelId}
						className="data-[size=default]:h-11 pointer-fine:data-[size=default]:h-9"
					>
						<SelectValue placeholder="Choose a route" />
					</SelectTrigger>
					<SelectContent>
						<SelectGroup>
							{EXAM_ROUTES.map((route) => (
								<SelectItem key={route.id} value={route.id}>
									{route.name}
								</SelectItem>
							))}
							<SelectItem value={NO_ROUTE}>No route</SelectItem>
						</SelectGroup>
					</SelectContent>
				</Select>
			</div>
			<Refusal id={refusalId} text={refusal} />
		</div>
	);
}

/** mounted and never hidden: a region that appears holding its text is read by nobody */
function Refusal({
	id,
	text,
	className,
}: {
	id: string;
	text: string | null;
	className?: string;
}) {
	return (
		<div className={cn("empty:sr-only", className)} role="alert">
			{text === null ? null : <FieldMessage id={id}>{text}</FieldMessage>}
		</div>
	);
}

interface RowProps {
	item: RecruitJourneyItem;
	recruit: RecruitPage;
	today: string;
	writes: Writes;
}

function ItemRow(props: RowProps) {
	switch (props.item.kind) {
		case "tick":
			return <TickRow {...props} />;
		case "dated":
		case "payment":
			return <RecordRow {...props} />;
		case "coded-on":
			return <CodedOnRow {...props} />;
		case "agent-code":
			return <AgentCodeRow {...props} />;
	}
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const row = cn(
	"flex flex-wrap items-start gap-x-3 not-last:shadow-(--divider-bottom)",
);
const rowLabel = cn("flex min-h-11 min-w-0 flex-1 items-start gap-3 py-3");
const lead = cn("flex h-5 w-5 shrink-0 items-center justify-center");
const checkbox = cn(
	"size-(--checkbox-size) accent-met focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)",
);
const rowRefusal = cn("basis-full pb-2 pl-8");
const rowControls = cn(
	"flex shrink-0 flex-wrap items-center gap-2 py-1.5 max-md:basis-full max-md:pb-3 max-md:pl-8",
);
const rowMeta = cn("shrink-0 py-3 text-note text-muted-foreground");
const pill = cn(
	"rounded-pill bg-secondary px-2 py-px text-tab font-semibold text-(--text-subtle)",
);

/** the item's name, its note, and where it is held to another route than the recruit's */
function ItemText({
	item,
	route,
	showNote = true,
}: {
	item: RecruitJourneyItem;
	route: ExamRoute | null;
	showNote?: boolean;
}) {
	const offRoute = isOffRoute(item, route);
	return (
		<span className="flex min-w-0 flex-col gap-0.5">
			<span className={cn("text-ui", offRoute && "text-muted-foreground")}>
				{item.name}
			</span>
			{showNote && item.note ? (
				<span className="text-note text-muted-foreground">{item.note}</span>
			) : null}
			{offRoute && route !== null ? (
				<span className={cn(pill, "self-start")}>
					not on {routeName.get(route)}
				</span>
			) : null}
		</span>
	);
}

/** a plain tick: ticked is done today, unticked is a mis-tick corrected */
function TickRow({ item, recruit, writes }: RowProps) {
	const refusalId = useId();
	const { pending, refusal, run } = useWrite();
	const [pressed, setPressed] = useState<boolean | null>(null);
	const ref = { recruitId: recruit.id, itemId: item.id };

	const toggle = async (event: ChangeEvent<HTMLInputElement>) => {
		if (pending) return;
		const on = event.target.checked;
		setPressed(on);
		await run(() => (on ? writes.onTick(ref) : writes.onUntick(ref)));
		setPressed(null);
	};

	return (
		<li aria-busy={pending} className={row}>
			<label className={rowLabel}>
				<span className={lead}>
					<input
						aria-describedby={refusal === null ? undefined : refusalId}
						checked={pressed ?? item.done}
						className={checkbox}
						onChange={toggle}
						type="checkbox"
					/>
				</span>
				<ItemText item={item} route={recruit.examRoute} />
			</label>
			{item.progress === null ? null : (
				<time className={rowMeta} dateTime={item.progress.doneOn}>
					{shortDayLabel(item.progress.doneOn)}
				</time>
			)}
			<Refusal className={rowRefusal} id={refusalId} text={refusal} />
		</li>
	);
}

type Missing = { date: boolean; receipt: boolean };
const NOTHING_MISSING: Missing = { date: false, receipt: false };

/**
 * a dated tick or a payment: the date it happened or was paid, and a payment's official receipt
 * number, both given before the tick lands. a done one shows what it recorded; unticking it hands
 * the values back to the boxes, so a correction is untick, fix, tick
 */
function RecordRow({ item, recruit, today, writes }: RowProps) {
	const payment = item.kind === "payment";
	const refusalId = useId();
	const sessionId = useId();
	const { pending, refusal, setRefusal, run } = useWrite();
	const [pressed, setPressed] = useState<boolean | null>(null);
	const [date, setDate] = useState("");
	const [receipt, setReceipt] = useState("");
	const [missing, setMissing] = useState<Missing>(NOTHING_MISSING);
	const dateBox = useRef<HTMLInputElement>(null);
	const receiptBox = useRef<HTMLInputElement>(null);
	const ref = { recruitId: recruit.id, itemId: item.id };
	const describedBy = refusal === null ? undefined : refusalId;

	const markDone = async () => {
		const typedReceipt = receipt.trim();
		const held: Missing = {
			date: date === "",
			receipt: payment && typedReceipt === "",
		};
		if (held.date || held.receipt) {
			setMissing(held);
			setRefusal(missingWording(held, payment));
			(held.date ? dateBox : receiptBox).current?.focus();
			return;
		}
		if (date > today) {
			setMissing({ date: true, receipt: false });
			setRefusal(recruitRefusal({ ok: false, reason: "future_day" }));
			dateBox.current?.focus();
			return;
		}
		setPressed(true);
		await run(() =>
			writes.onTick({
				...ref,
				doneOn: date,
				receiptNumber: payment ? typedReceipt : undefined,
			}),
		);
		setPressed(null);
	};

	const untick = async () => {
		const recorded = item.progress;
		setPressed(false);
		const landed = await run(() => writes.onUntick(ref));
		setPressed(null);
		if (landed && recorded !== null) {
			setDate(recorded.doneOn);
			setReceipt(recorded.receiptNumber ?? "");
		}
	};

	const toggle = (event: ChangeEvent<HTMLInputElement>) => {
		if (pending) return;
		void (event.target.checked ? markDone() : untick());
	};

	const dateLabel = payment ? "Date paid" : "Date";
	const boxDescribedBy =
		[item.session && sessionId, describedBy].filter(Boolean).join(" ") ||
		undefined;

	return (
		<li aria-busy={pending} className={row}>
			<label className={rowLabel}>
				<span className={lead}>
					<input
						aria-describedby={boxDescribedBy}
						checked={pressed ?? item.done}
						className={checkbox}
						onChange={toggle}
						type="checkbox"
					/>
				</span>
				<ItemText item={item} route={recruit.examRoute} />
			</label>
			{item.session === null ? null : (
				<div className={sessionMeta} id={sessionId}>
					<SessionDay session={item.session} />
				</div>
			)}
			{item.progress !== null ? (
				<span className={cn(rowMeta, "flex flex-wrap gap-x-3")}>
					<span>
						{item.progress.via === null
							? null
							: `${careerPreviewVia[item.progress.via]}, `}
						<time dateTime={item.progress.doneOn}>
							{shortDayLabel(item.progress.doneOn)}
						</time>
					</span>
					{item.progress.receiptNumber === null ? null : (
						<span>
							OR{" "}
							<span className="font-mono text-foreground">
								{item.progress.receiptNumber}
							</span>
						</span>
					)}
				</span>
			) : (
				<div className={rowControls}>
					<Input
						aria-describedby={missing.date ? describedBy : undefined}
						aria-invalid={missing.date ? true : undefined}
						aria-label={`${dateLabel}, ${item.name}`}
						className={cn(dateField, invalidControl)}
						max={today}
						onChange={(event) => {
							setDate(event.target.value);
							setMissing((prior) => ({ ...prior, date: false }));
						}}
						ref={dateBox}
						type="date"
						value={date}
					/>
					{payment ? (
						<Input
							aria-describedby={missing.receipt ? describedBy : undefined}
							aria-invalid={missing.receipt ? true : undefined}
							aria-label={`OR number, ${item.name}`}
							autoComplete="off"
							className={cn(codeField, invalidControl)}
							maxLength={40}
							onChange={(event) => {
								setReceipt(event.target.value);
								setMissing((prior) => ({ ...prior, receipt: false }));
							}}
							placeholder="OR number"
							ref={receiptBox}
							size={12}
							value={receipt}
						/>
					) : null}
				</div>
			)}
			<Refusal className={rowRefusal} id={refusalId} text={refusal} />
		</li>
	);
}

// shrinks where the row meta holds its width: a long venue wraps within its own line
const sessionMeta = cn(rowMeta, "flex min-w-0 shrink flex-col gap-0.5");

/**
 * the session the recruit is down for: its day and time, then its venue, then its link, a line
 * each where set, as the recruit's own page reads it
 */
function SessionDay({ session }: { session: ItemSession }) {
	return (
		<>
			<div>
				On{" "}
				<time dateTime={session.heldOn}>{shortDayLabel(session.heldOn)}</time>
				{session.startsAt === null ? null : `, ${clockLabel(session.startsAt)}`}
			</div>
			{session.place === null ? null : <div>{session.place}</div>}
			{session.meetingLink === null ? null : (
				<MeetingLink href={session.meetingLink} standalone />
			)}
		</>
	);
}

const dateField = cn("h-11 w-auto px-3 pointer-fine:h-9");
const codeField = cn("h-11 w-auto px-3 font-mono pointer-fine:h-9");

function missingWording(held: Missing, payment: boolean): string {
	if (!payment) return "Pick the date first.";
	if (held.date && held.receipt)
		return "Pick the date paid and enter the OR number first.";
	return held.date ? "Pick the date paid first." : "Enter the OR number first.";
}

/** *date coded*: the agent list's appointment date through the recruit's code, never typed here */
function CodedOnRow({ item, recruit }: RowProps) {
	return (
		<li className={row}>
			<div className={rowLabel}>
				<span className={cn(lead, "text-muted-foreground")}>
					<LockIcon aria-hidden="true" className="size-4" />
				</span>
				<ItemText item={item} route={recruit.examRoute} showNote={false} />
			</div>
			<span className={rowMeta}>
				{item.progress === null ? (
					"waiting for the Agent List import"
				) : (
					<>
						<time dateTime={item.progress.doneOn}>
							{shortDayLabel(item.progress.doneOn)}
						</time>
						, from the Agent List import
					</>
				)}
			</span>
		</li>
	);
}

function AgentCodeRow(props: RowProps) {
	return props.recruit.isAgent ? (
		<SeatCodeRow {...props} />
	) : (
		<AgentCodeEditor {...props} />
	);
}

/** an agent's code is their seat's now, and the server refuses an edit: shown, not offered */
function SeatCodeRow({ item, recruit }: RowProps) {
	return (
		<li className={row}>
			<div className={rowLabel}>
				<span className={cn(lead, "text-muted-foreground")}>
					<LockIcon aria-hidden="true" className="size-4" />
				</span>
				<ItemText item={item} route={recruit.examRoute} showNote={false} />
			</div>
			<span className={cn(rowMeta, "font-mono text-foreground")}>
				{recruit.agentCode}
			</span>
		</li>
	);
}

/**
 * *agent code*: the code the recruit was given once coded, typed here. the box holds the saved
 * code; emptying it and saving clears it
 */
function AgentCodeEditor({ item, recruit, writes }: RowProps) {
	const boxId = useId();
	const refusalId = useId();
	const { pending, refusal, setRefusal, run } = useWrite();
	const saved = useSaveConfirmation();
	const [code, setCode] = useState(recruit.agentCode ?? "");
	const [invalid, setInvalid] = useState(false);
	const typed = code.trim();
	const held = pending || typed === (recruit.agentCode ?? "");

	const save = async () => {
		if (held) return;
		const agentCode = typed === "" ? null : agentCodeInput.safeParse(typed);
		if (agentCode !== null && !agentCode.success) {
			setInvalid(true);
			setRefusal("Use letters, digits and dashes, 16 at most.");
			return;
		}
		const landed = await run(() =>
			writes.onSetAgentCode({
				recruitId: recruit.id,
				agentCode: agentCode === null ? null : agentCode.data,
			}),
		);
		setInvalid(!landed);
		if (landed) saved.confirm();
	};

	return (
		<li className={row}>
			<label className={rowLabel} htmlFor={boxId}>
				<span className={lead} />
				<ItemText item={item} route={recruit.examRoute} showNote={false} />
			</label>
			<form
				className={rowControls}
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<Input
					aria-describedby={refusal === null ? undefined : refusalId}
					aria-invalid={invalid ? true : undefined}
					autoComplete="off"
					className={cn(codeField, invalidControl)}
					id={boxId}
					maxLength={16}
					onChange={(event) => {
						setCode(event.target.value);
						setInvalid(false);
						saved.clear();
					}}
					size={12}
					spellCheck={false}
					value={code}
				/>
				<Button
					aria-busy={pending}
					aria-disabled={held}
					className="h-11 px-4 aria-disabled:opacity-(--overlay-disabled) pointer-fine:h-9"
					type="submit"
				>
					{pending ? "Saving…" : saved.showing ? "Saved" : "Save"}
				</Button>
			</form>
			<Refusal className={rowRefusal} id={refusalId} text={refusal} />
		</li>
	);
}
