import {
	ChevronDownIcon,
	ChevronRightIcon,
	type LucideIcon,
	PlusIcon,
} from "lucide-react";
import {
	type ReactElement,
	type ReactNode,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import type { Promotion } from "@/carrier/promotion.server";
import {
	formatPoints,
	longDayLabel,
	shortDayLabel,
	tenureLabel,
} from "@/components/agent/format";
import { metPill, PromotionCards } from "@/components/agent/promotion-cards";
import { MET_FILL } from "@/components/agent/promotion-gates";
import { navIcons } from "@/components/app-shell/app-shell";
import { placeWords } from "@/components/challenge/format";
import { FieldMessage } from "@/components/form/field-message";
import {
	type CloseOutcome,
	CloseSeatButton,
} from "@/components/team/close-seat-dialog";
import {
	ResendInviteButton,
	type ResendOutcome,
} from "@/components/team/resend-invite-button";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandGroup,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { AgentDetail, MoveAgentResult } from "@/team/agent-detail.server";
import { everyMember, type TeamMember } from "@/team/members";
import { CrumbTrail } from "./crumb-trail";
import { InactiveToggle, type SetInactive } from "./mark-inactive";
import { MemberAvatar, StatusChip, TeamRows } from "./team-rows";
import { UplinePicker } from "./upline-picker";

/** what the caller spreads onto its router's link, so this stays router-free */
export type LinkProps = { className: string; children: ReactNode };

/** a running challenge the agent is in, read from their own seat */
export interface AgentChallenge {
	id: string;
	title: string;
	/** yyyy-mm-dd */
	endsOn: string;
	points: number;
	/** 1-based, in a field of `of` members */
	place: number;
	of: number;
	/** the goal's points; null for a challenge with none, which draws no bar */
	goal: number | null;
	/** null exactly when `goal` is */
	met: boolean | null;
}

/** a challenge the agent is not in and could be added to */
export interface JoinableChallenge {
	id: string;
	title: string;
	/** yyyy-mm-dd */
	startsOn: string;
	/** yyyy-mm-dd */
	endsOn: string;
	upcoming: boolean;
}

export type AddOutcome = { ok: true } | { ok: false; reason: "gone" };

/** the screens that filter to one agent */
export type AgentScreen = "production" | "sales" | "recruitment" | "activities";

export interface AgentDetailViewProps {
	/** the seat's read, without the month's self-reported figures: the unit screens carry those */
	detail: Omit<AgentDetail, "month" | "recorded">;
	/** the crumb back: the caller's own link element, so the anchor stays the router's and this stays router-free */
	backLink: ReactElement;
	/** manila yyyy-mm-dd: tenure reads off the joined date against this */
	today: string;
	/** every agent the seat could be moved under, name and code, already ordered */
	uplineChoices: { agentCode: string; name: string }[];
	/** ends this agent's sign-in; offered on every seat but one already closed */
	onCloseSeat: () => Promise<CloseOutcome>;
	/** *Mark inactive* beside *Close seat*, or *Mark active* on a tagged agent; without it neither is drawn */
	onSetInactive?: SetInactive;
	/** who their directs fall under once they are tagged inactive */
	inactiveUpline?: { name: string } | null;
	onMove: (reportsTo: string) => Promise<MoveAgentResult>;
	onOpenAgent: (agentCode: string) => void;
	/** offered only while the seat is invited and not yet signed in */
	onResendInvite: () => Promise<ResendOutcome>;
	/**
	 * this agent's four gates and the subteam figure read off them, as the um may read them
	 * (decisions.md §Promotion). null is a code the unit's table seats nobody on, which has no
	 * gates rather than empty ones: the section and the figure both stay off the screen
	 */
	promotion: Promotion | null;
	/** the running challenges the agent is in, in the order they are drawn */
	challenges: AgentChallenge[];
	/** running and upcoming challenges they are not in, already ordered soonest first */
	joinable: JoinableChallenge[];
	/** resolves once the write answers; on ok the chooser closes and the caller re-reads */
	onAddToChallenge: (challengeId: string) => Promise<AddOutcome>;
	/** one of the four screens, filtered to this agent */
	screenLink: (screen: AgentScreen, props: LinkProps) => ReactElement;
	/** a challenge's own page: each challenge row is one link */
	challengeLink: (challengeId: string, props: LinkProps) => ReactElement;
	/** the Challenges screen, where the chooser with nothing to offer sends the um */
	startChallengeLink: (props: LinkProps) => ReactElement;
	className?: string;
}

// hairlines between the cells of a card, drawn by the grid's own ground showing through.
// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const hairlines = cn("grid gap-px bg-border");

export function AgentDetailView({
	detail,
	backLink,
	today,
	uplineChoices,
	onCloseSeat,
	onSetInactive,
	inactiveUpline,
	onMove,
	onOpenAgent,
	onResendInvite,
	promotion,
	challenges,
	joinable,
	onAddToChallenge,
	screenLink,
	challengeLink,
	startChallengeLink,
	className,
}: AgentDetailViewProps) {
	const { member, reportsTo, downline, signIn } = detail;
	// the write refuses a loop; a choice that can only be refused is never offered
	const choices = useMemo(() => {
		const closed = codesAtOrBelow(member);
		return uplineChoices.filter((choice) => !closed.has(choice.agentCode));
	}, [uplineChoices, member]);

	return (
		<div className={cn("flex flex-col gap-8", className)}>
			<div className="flex flex-col gap-3">
				{/* phone: the crumb and Close seat share a row, the email under both.
				    wider: one line, Close seat at its far end */}
				<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 sm:flex sm:flex-wrap sm:items-baseline">
					<CrumbTrail
						back={backLink}
						className="min-w-0"
						current={member.name}
					/>
					<div className="col-span-2 row-start-2 flex flex-wrap items-baseline gap-x-3 sm:contents">
						<span className="text-caption font-regular text-muted-foreground [overflow-wrap:anywhere]">
							{signIn.email}
						</span>
						{signIn.status === "invited" ? (
							<ResendInviteButton look="text" onResend={onResendInvite} />
						) : null}
					</div>
					<div className="col-start-2 row-start-1 flex flex-wrap items-baseline justify-end gap-x-4 gap-y-1 sm:ml-auto">
						{onSetInactive ? (
							<InactiveToggle
								member={member}
								onSet={onSetInactive}
								upline={inactiveUpline ?? null}
							/>
						) : null}
						{signIn.status === "closed" ? null : (
							<CloseSeatButton
								agentName={member.name}
								look="text"
								onClose={onCloseSeat}
							/>
						)}
					</div>
				</div>

				<dl
					className={cn(
						hairlines,
						"grid-cols-2 overflow-hidden rounded-md shadow-(--ring-default) lg:grid-cols-6",
					)}
				>
					<Fact label="Agent code">
						<span className="font-mono font-bold">{member.agentCode}</span>
					</Fact>
					<Fact label="Status">
						<span className="flex h-6 items-center">
							<StatusChip
								inactive={member.inactiveSince !== null}
								status={member.status}
							/>
							{member.inactiveSince === null ? null : (
								<span className="ml-2 text-caption font-regular text-muted-foreground">
									Inactive since {shortDayLabel(member.inactiveSince)}
								</span>
							)}
						</span>
					</Fact>
					<Fact label="Joined">
						{member.joined === null ? (
							<span className="text-muted-foreground">No date</span>
						) : (
							<span className="flex items-baseline gap-2 whitespace-nowrap">
								{longDayLabel(member.joined)}
								<span className="text-caption text-(--text-placeholder)">
									{tenureLabel(member.joined, today)}
								</span>
							</span>
						)}
					</Fact>
					<Fact label="Manpower">{downline}</Fact>
					<Fact className="col-span-2" label="Reports to">
						<div className="flex items-center gap-3">
							{reportsTo === null ? (
								<span className="whitespace-nowrap text-muted-foreground">
									Nobody above them
								</span>
							) : (
								<span className="flex min-w-0 items-center gap-2">
									<MemberAvatar name={reportsTo.name} />
									<span className="truncate">{reportsTo.name}</span>
								</span>
							)}
							<ChangeUpline
								agentName={member.name}
								choices={choices}
								onMove={onMove}
							/>
						</div>
					</Fact>
				</dl>
			</div>

			<SeeThisAgentIn screenLink={screenLink} />
			<Challenges
				agentName={member.name}
				challengeLink={challengeLink}
				challenges={challenges}
				joinable={joinable}
				onAdd={onAddToChallenge}
				startChallengeLink={startChallengeLink}
			/>
			<section className="flex flex-col gap-2">
				<h2 className="font-display text-h4">Direct agents</h2>
				<TeamRows
					empty="Nobody reports to them yet."
					label="Direct agents"
					onOpenAgent={onOpenAgent}
					rows={member.directs}
					today={today}
				/>
			</section>
			{promotion === null ? null : (
				// the cards size their grid off the production container their own page names
				<PromotionCards
					className="@container/production"
					promotion={promotion}
				/>
			)}
		</div>
	);
}

function Fact({
	label,
	children,
	className,
}: {
	label: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("flex flex-col gap-1.5 bg-card px-5 py-4", className)}>
			<dt className="text-caption font-regular text-muted-foreground">
				{label}
			</dt>
			<dd className="text-control">{children}</dd>
		</div>
	);
}

const refusal: Record<
	Extract<MoveAgentResult, { ok: false }>["reason"],
	string
> = {
	cycle: "That would put them under their own downline.",
	unknown_agent: "That agent is no longer on the team.",
	unknown_upline: "That agent is no longer on the team.",
	// the agent is dropped from the choices, so this one has no way in from here
	self: "They can't report to themselves.",
};

/** the Change control beside *Reports to* */
function ChangeUpline({
	agentName,
	choices,
	onMove,
}: {
	agentName: string;
	choices: { agentCode: string; name: string }[];
	onMove: (reportsTo: string) => Promise<MoveAgentResult>;
}) {
	return (
		<UplinePicker
			choices={choices}
			label="Who they report to"
			onChoose={async (agentCode) => {
				const result = await onMove(agentCode);
				return result.ok ? null : refusal[result.reason];
			}}
			trigger={
				<Button
					aria-label={`Change who ${agentName} reports to`}
					className="h-7 rounded-md px-2.5 shadow-(--ring-strong)"
					type="button"
					variant="outline"
				>
					{/* the role sits on a child: on the button the base's text-sm survives the
					    vendored cn and is emitted after every role, so it wins */}
					<span className="text-caption">Change</span>
					{/* the base sizes an svg carrying no size- class to 16px, a step off the label */}
					<ChevronDownIcon className="size-3" data-icon="inline-end" />
				</Button>
			}
		/>
	);
}

/** the agent and everyone under them: the codes a move onto could only be refused */
const codesAtOrBelow = (member: TeamMember): ReadonlySet<string> =>
	new Set(everyMember([member]).map((one) => one.agentCode));

const screens: { screen: AgentScreen; label: string; icon: LucideIcon }[] = [
	{
		screen: "production",
		label: "Production",
		icon: navIcons["unit-production"],
	},
	{ screen: "sales", label: "Sales", icon: navIcons.sales },
	{ screen: "recruitment", label: "Recruitment", icon: navIcons.recruitment },
	{ screen: "activities", label: "Activities", icon: navIcons.activities },
];

/** the unit screens that filter to one agent, where the agent's figures live */
function SeeThisAgentIn({
	screenLink,
}: {
	screenLink: AgentDetailViewProps["screenLink"];
}) {
	const titleId = useId();
	return (
		<nav aria-labelledby={titleId} className="flex flex-col gap-2">
			<h2 className="text-note font-medium text-muted-foreground" id={titleId}>
				See this agent in
			</h2>
			<ul
				className={cn(
					hairlines,
					"grid-cols-2 overflow-hidden rounded-md shadow-(--ring-default) lg:grid-cols-4",
				)}
			>
				{screens.map(({ screen, label, icon: Icon }) => (
					<li className="flex bg-card" key={screen}>
						{screenLink(screen, {
							className: cn(
								"flex min-h-11 flex-1 items-center gap-2 px-4 py-3 no-underline outline-none hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
							),
							children: (
								<>
									<Icon
										aria-hidden="true"
										className="size-4 shrink-0 text-muted-foreground"
									/>
									<span className="text-ui">{label}</span>
									<ChevronRightIcon
										aria-hidden="true"
										className="ml-auto size-4 shrink-0 text-(--text-placeholder)"
									/>
								</>
							),
						})}
					</li>
				))}
			</ul>
		</nav>
	);
}

const challengeBar = cn(
	"rounded-(--radius-track) [&>[data-slot=progress-indicator]]:bg-(--slate-700)",
);

function Challenges({
	agentName,
	challenges,
	joinable,
	onAdd,
	challengeLink,
	startChallengeLink,
}: {
	agentName: string;
	challenges: AgentChallenge[];
	joinable: JoinableChallenge[];
	onAdd: AgentDetailViewProps["onAddToChallenge"];
	challengeLink: AgentDetailViewProps["challengeLink"];
	startChallengeLink: AgentDetailViewProps["startChallengeLink"];
}) {
	return (
		<section className="flex flex-col gap-2">
			<h2 className="font-display text-h4">Challenges</h2>
			{challenges.length === 0 ? null : (
				<ul className="overflow-hidden rounded-md bg-card shadow-(--ring-default)">
					{challenges.map((challenge) => (
						<li
							className="not-last:shadow-(--divider-bottom)"
							key={challenge.id}
						>
							{challengeLink(challenge.id, {
								className: cn(
									"grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-5 py-3 no-underline outline-none hover:bg-muted focus-visible:shadow-(--ring-focus-inset)",
									"lg:min-h-10 lg:grid-cols-[minmax(0,12fr)_minmax(0,7fr)_minmax(0,11fr)_auto] lg:gap-3",
								),
								children: <ChallengeRow challenge={challenge} />,
							})}
						</li>
					))}
				</ul>
			)}
			<AddToChallenge
				agentName={agentName}
				inAny={challenges.length > 0}
				joinable={joinable}
				onAdd={onAdd}
				startChallengeLink={startChallengeLink}
			/>
		</section>
	);
}

/**
 * phone: title and end date, then the standing beside the goal, then the bar across.
 * wider: title, standing and goal a column each, the goal's bar under its own line
 */
function ChallengeRow({ challenge }: { challenge: AgentChallenge }) {
	const { title, endsOn, points, place, of, goal, met } = challenge;
	return (
		<>
			<span className="col-span-2 flex items-baseline justify-between gap-3 lg:col-span-1 lg:flex-col lg:items-start lg:justify-start lg:gap-0">
				<span className="text-row-title">{title}</span>
				<span className="whitespace-nowrap text-caption font-regular text-muted-foreground">
					Ends {shortDayLabel(endsOn)}
				</span>
			</span>
			{/* no place at zero points: nothing has been scored to rank */}
			{points === 0 ? (
				<span className="text-ui">No points yet</span>
			) : (
				<span className="flex items-baseline gap-1 lg:flex-col lg:gap-0">
					<span className="text-ui">{formatPoints(points)} pts</span>
					<span className="text-caption font-regular text-muted-foreground">
						{placeWords(place, false)} of {of}
					</span>
				</span>
			)}
			{goal === null ? null : (
				<span className="contents lg:flex lg:flex-col lg:gap-1.5">
					<span className="flex items-center justify-end gap-2 lg:justify-between">
						<span className="text-note">Goal {formatPoints(goal)}</span>
						{met ? (
							<span className={metPill}>Met</span>
						) : (
							<span className="text-note font-semibold text-short">
								{formatPoints(goal - points)} short
							</span>
						)}
					</span>
					{/* the figures above carry the reading; the bar is the same fact drawn */}
					<Progress
						aria-hidden="true"
						className={cn("col-span-2", challengeBar, met && MET_FILL)}
						value={Math.min(100, (points / goal) * 100)}
					/>
				</span>
			)}
			<ChevronRightIcon
				aria-hidden="true"
				className="size-4 shrink-0 text-(--text-placeholder) max-lg:hidden lg:col-start-4 lg:row-start-1"
			/>
		</>
	);
}

type Adding =
	| { kind: "idle" }
	| { kind: "adding"; challengeId: string }
	| { kind: "refused"; message: string };

const addRefusal: Record<Extract<AddOutcome, { ok: false }>["reason"], string> =
	{ gone: "That challenge no longer exists." };

const unsaved = "The change didn't save. Try again.";

/** the press under the list, and the chooser of challenges it opens */
function AddToChallenge({
	agentName,
	inAny,
	joinable,
	onAdd,
	startChallengeLink,
}: {
	agentName: string;
	inAny: boolean;
	joinable: JoinableChallenge[];
	onAdd: AgentDetailViewProps["onAddToChallenge"];
	startChallengeLink: AgentDetailViewProps["startChallengeLink"];
}) {
	const [open, setOpen] = useState(false);
	const [adding, setAdding] = useState<Adding>({ kind: "idle" });
	const listRef = useRef<HTMLDivElement>(null);
	const errorId = useId();

	const add = async (challengeId: string) => {
		if (adding.kind === "adding") return;
		setAdding({ kind: "adding", challengeId });
		try {
			const outcome = await onAdd(challengeId);
			if (!outcome.ok) {
				setAdding({ kind: "refused", message: addRefusal[outcome.reason] });
				return;
			}
			// the caller re-reads: the challenge's row, and the press's own words, say it landed
			setAdding({ kind: "idle" });
			setOpen(false);
		} catch {
			setAdding({ kind: "refused", message: unsaved });
		}
	};

	const trailing = (challenge: JoinableChallenge) => {
		if (adding.kind === "adding" && adding.challengeId === challenge.id)
			return "Adding…";
		return challenge.upcoming
			? `Starts ${shortDayLabel(challenge.startsOn)}`
			: `Ends ${shortDayLabel(challenge.endsOn)}`;
	};

	return (
		<Popover
			onOpenChange={(next) => {
				setOpen(next);
				// a refusal answers the pick that earned it; the next opening starts clean
				if (!next) setAdding({ kind: "idle" });
			}}
			open={open}
		>
			<PopoverTrigger asChild>
				<Button className="h-9 gap-2 self-start px-3" type="button">
					<PlusIcon data-icon="inline-start" />
					{/* the role sits on a child: on the button the base's text-sm wins */}
					<span className="text-ui">
						{inAny ? "Add to another" : "Add to a challenge"}
					</span>
					{/* the base sizes an svg carrying no size- class to 16px, a step off the label */}
					<ChevronDownIcon className="size-3" data-icon="inline-end" />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={cn(
					"w-(--dropdown-w)",
					joinable.length === 0 ? "gap-2 p-3" : "gap-0 p-0",
				)}
				// no search field to take focus: the list itself does, and cmdk walks it by arrow key
				onOpenAutoFocus={(event) => {
					if (joinable.length === 0) return;
					event.preventDefault();
					listRef.current?.focus();
				}}
			>
				{joinable.length === 0 ? (
					<>
						<p className="text-subtle text-muted-foreground">
							No challenge to add them to.
						</p>
						{startChallengeLink({
							className: cn(
								"self-start rounded-md text-ui underline outline-none focus-visible:shadow-(--ring-focus)",
							),
							children: "Start a challenge",
						})}
					</>
				) : (
					<>
						<Command label={`Add ${agentName} to a challenge`}>
							<CommandList
								aria-describedby={
									adding.kind === "refused" ? errorId : undefined
								}
								label={`Add ${agentName} to a challenge`}
								ref={listRef}
							>
								<CommandGroup>
									{joinable.map((challenge) => (
										<CommandItem
											key={challenge.id}
											onSelect={() => add(challenge.id)}
											value={challenge.id}
										>
											<span className="min-w-0 flex-1 truncate text-ui">
												{challenge.title}
											</span>
											<span className="whitespace-nowrap text-caption font-regular text-muted-foreground">
												{trailing(challenge)}
											</span>
										</CommandItem>
									))}
								</CommandGroup>
							</CommandList>
						</Command>
						<div role="alert">
							{adding.kind === "refused" ? (
								<div className="px-2 pb-2">
									<FieldMessage id={errorId}>{adding.message}</FieldMessage>
								</div>
							) : null}
						</div>
					</>
				)}
			</PopoverContent>
		</Popover>
	);
}
