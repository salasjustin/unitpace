import { PencilIcon, Trash2Icon } from "lucide-react";
import {
	Fragment,
	type ReactElement,
	type ReactNode,
	useId,
	useState,
} from "react";
import type { Occupation } from "@/activity/catalogue.server";
import type { RowClientCount } from "@/challenge/challenge-clients.server";
import type {
	ChallengeDetail,
	ChallengeWriteResult,
} from "@/challenge/compose-challenge.server";
import { agentCount, formatPoints } from "@/components/agent/format";
import { dangerOutline } from "@/components/danger-press";
import { RankCrown } from "@/components/rank-crown";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/um/confirm-dialog";
import { CrumbTrail } from "@/components/um/crumb-trail";
import { MemberAvatar } from "@/components/um/team-rows";
import { useFocusReturn } from "@/components/use-focus-return";
import { daysApart } from "@/lib/manila-week";
import { cn } from "@/lib/utils";
import { refusalLine } from "./challenge-refusals";
import {
	elapsedPercent,
	phaseOf,
	placeWords,
	rangeLabel,
	startsInLabel,
} from "./format";
import { MemberMark, markTone, memberMark } from "./goal-mark";
import { PrizeCard } from "./prize-card";
import { rowBaseName, rowTakes } from "./rows";
import { standingsOf } from "./standings";

export interface ChallengePageProps {
	/** the challenge as composed, with its standings as they read now */
	challenge: ChallengeDetail;
	/** per row on client history, the unit's clients it pays for; none for a row on any client */
	clientCounts: RowClientCount[];
	/** the unit's occupation list, which names the one a row narrows its clients to */
	occupations: Occupation[];
	/** manila yyyy-mm-dd */
	today: string;
	/** the crumb back to Challenges: the route's own link element */
	backLink: ReactElement;
	/** the way into the composer: the route's own link, drawn with the press's class and words */
	editLink: (props: { className: string; children: ReactNode }) => ReactElement;
	/** deletes it with its rows, groups and standings; the caller leaves the page on ok */
	onDelete: () => Promise<ChallengeWriteResult>;
	className?: string;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
// a page press is its words from sm up and its icon alone on a phone, square at the same height
const pagePress = cn("h-10 px-4 max-sm:size-10 max-sm:px-0");
const card = cn("overflow-hidden rounded-md bg-card frame");
const standingColumns = cn(
	"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5",
);
// the caption role sits on the header row: the vendored head re-merges with the plain cn and
// would drop an unregistered role against the colour
const headCell = cn("h-auto px-5 py-2 text-muted-foreground");
const bodyCell = cn("px-5 py-2.5 text-ui font-regular");
const activityRow = cn(
	"col-span-3 grid grid-cols-subgrid items-center hover:bg-transparent",
);
const section = cn("flex flex-col gap-2");
const sectionHeading = cn("flex items-baseline gap-2.5");
// a grid, so the name column takes the rest and the counts their content. chromium, gecko and
// webkit 17+ keep table semantics under display grid; display contents would not
const activityTable = cn(card, "grid grid-cols-[minmax(0,1fr)_auto_auto]");
const sectionEmpty = cn("text-note text-muted-foreground");
const occupationChip = cn("rounded-pill bg-muted px-2 text-note");
const codedChip = cn(
	"self-start rounded-pill bg-secondary px-2 py-0.5 text-caption",
);

/** where the window stands today, in words: `day 9 of 15`, `starts in 3 days`, `ended` */
function whenLine(start: string, end: string, today: string): string {
	const phase = phaseOf({ startDate: start, endDate: end }, today);
	if (phase === "upcoming") return `starts ${startsInLabel(start, today)}`;
	if (phase === "ended") return "ended";
	return `day ${daysApart(start, today) + 1} of ${daysApart(start, end) + 1}`;
}

const codedChipLabel = (days: number) =>
	days === 1 ? "First day coded" : `First ${formatPoints(days)} days coded`;

/**
 * one challenge (the *Challenge* board): its window and prize, what each row paid, and its
 * standings with each member marked against the goal
 */
export function ChallengePage({
	challenge,
	clientCounts,
	occupations,
	today,
	backLink,
	editLink,
	onDelete,
	className,
}: ChallengePageProps) {
	const [deleting, setDeleting] = useState(false);
	useFocusReturn(deleting);
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<div className="flex flex-col gap-3">
				<CrumbTrail
					actions={
						<div className="flex shrink-0 gap-2">
							{editLink({
								className: cn(
									buttonVariants({ variant: "outline" }),
									pagePress,
									"border-input no-underline",
								),
								children: (
									<>
										<PencilIcon aria-hidden="true" className="sm:hidden" />
										<span className="max-sm:sr-only">Edit challenge</span>
									</>
								),
							})}
							<Button
								className={cn(pagePress, dangerOutline)}
								onClick={() => setDeleting(true)}
								type="button"
								variant="destructive"
							>
								<Trash2Icon aria-hidden="true" className="sm:hidden" />
								<span className="max-sm:sr-only">Delete challenge</span>
							</Button>
						</div>
					}
					back={backLink}
					current={challenge.title}
				/>
				<div className="flex flex-col gap-2">
					<div className="flex flex-wrap items-baseline justify-between gap-x-4">
						<span className="text-subtle">
							{rangeLabel(challenge.startDate, challenge.endDate, {
								year: true,
							})}
						</span>
						<span className="text-note text-muted-foreground">
							{whenLine(challenge.startDate, challenge.endDate, today)}
						</span>
					</div>
					<Progress
						aria-label="Days gone"
						value={elapsedPercent(
							challenge.startDate,
							challenge.endDate,
							today,
						)}
					/>
					{challenge.firstDaysFromCoded === null ? null : (
						<span className={codedChip}>
							{codedChipLabel(challenge.firstDaysFromCoded)}
						</span>
					)}
				</div>
			</div>
			{deleting ? (
				<ConfirmDialog
					cancelLabel="Keep it"
					confirmingLabel="Deleting…"
					confirmLabel="Delete challenge"
					description="Its rows, groups and standings go with it. This can’t be undone."
					onAct={async () => refusalLine(await onDelete())}
					onOpenChange={setDeleting}
					title={`Delete “${challenge.title}”?`}
				/>
			) : null}

			{challenge.prize === null ? null : <PrizeCard prize={challenge.prize} />}

			<ByActivity
				challenge={challenge}
				clientCounts={clientCounts}
				occupations={occupations}
			/>
			<Standings challenge={challenge} />
		</div>
	);
}

/** the members' scores, named and ranked */
function standingsFor(challenge: ChallengeDetail) {
	const names = new Map(
		challenge.members.map((member) => [member.agentCode, member.name]),
	);
	return standingsOf(
		challenge.score.members.map((member) => ({
			agentCode: member.agentCode,
			name: names.get(member.agentCode) ?? null,
			points: member.total,
		})),
	);
}

/** the members ranked on points, heading row and body in the one card; each marked against the goal */
function Standings({ challenge }: { challenge: ChallengeDetail }) {
	const titleId = useId();
	const { members } = standingsFor(challenge);
	const { goal } = challenge;
	return (
		<section aria-labelledby={titleId} className={section}>
			<div className={sectionHeading}>
				<h2 className="font-display text-h4" id={titleId}>
					Standings
				</h2>
				<span className="text-note text-muted-foreground">
					{agentCount(members.length)}
					{goal
						? `, ${formatPoints(goal.points)} points each to meet the goal`
						: null}
				</span>
			</div>
			{members.length === 0 ? (
				<p className={sectionEmpty}>
					Nobody is in it yet. Add members from Edit challenge.
				</p>
			) : (
				<div className={card}>
					{/* the heads are drawn for the eye; each row's own words carry it for a screen reader */}
					<div
						aria-hidden="true"
						className={cn(
							standingColumns,
							"bg-(--surface-muted) py-2 text-caption text-muted-foreground shadow-(--divider-bottom)",
						)}
					>
						<span>Agent</span>
						<span className="text-right">Points</span>
					</div>
					<ol aria-labelledby={titleId}>
						{members.map((member) => {
							const name = member.name ?? member.agentCode;
							return (
								<li
									className={cn(
										standingColumns,
										"py-2.5 not-last:shadow-(--divider-bottom)",
									)}
									key={member.agentCode}
								>
									<span className="flex min-w-0 items-center gap-2">
										<MemberAvatar name={name} />
										<span className="truncate text-ui">{name}</span>
										{member.crown === null ? null : (
											<RankCrown place={member.crown} />
										)}
										<span className="sr-only">
											{member.crown === null
												? `, ${placeWords(member.place, member.tied)}`
												: member.tied
													? ", tied"
													: null}
										</span>
									</span>
									<span className="flex items-center justify-end gap-2 text-subtle">
										<span className={markTone(memberMark(member.points, goal))}>
											{formatPoints(member.points)}
											<span className="sr-only"> points</span>
										</span>
										<MemberMark goal={goal} points={member.points} />
									</span>
								</li>
							);
						})}
					</ol>
				</div>
			)}
		</section>
	);
}

/**
 * each row summed over the members: how many it counted, and what it paid after its caps. a row on
 * client history adds how many of the unit's clients it pays for, and their occupations
 */
function ByActivity({
	challenge,
	clientCounts,
	occupations,
}: {
	challenge: ChallengeDetail;
	clientCounts: RowClientCount[];
	occupations: Occupation[];
}) {
	const titleId = useId();
	const takes = rowTakes(challenge.score);
	return (
		<section aria-labelledby={titleId} className={section}>
			<div className={sectionHeading}>
				<h2 className="font-display text-h4" id={titleId}>
					Activities
				</h2>
			</div>
			{challenge.rows.length === 0 ? (
				<p className={sectionEmpty}>
					It pays for nothing yet. Add activities from Edit challenge.
				</p>
			) : (
				<table className={activityTable}>
					<TableHeader className="col-span-3 grid grid-cols-subgrid bg-(--surface-muted) text-caption">
						<TableRow className={activityRow}>
							<TableHead className={headCell}>Activity</TableHead>
							<TableHead className={cn(headCell, "text-right")}>
								Logged
							</TableHead>
							<TableHead className={cn(headCell, "text-right")}>
								Points
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody className="col-span-3 grid grid-cols-subgrid">
						{challenge.rows.map((row) => {
							const { name, details } = rowBaseName(row, occupations);
							const take = takes.get(row.id);
							const matched = clientCounts.find(
								(count) => count.rowId === row.id,
							);
							return (
								<TableRow className={activityRow} key={row.id}>
									<TableCell className={cn(bodyCell, "whitespace-normal")}>
										<span className="inline-flex flex-wrap items-baseline gap-x-2">
											<span>{name}</span>
											{details.map((detail) => (
												<Fragment key={detail}>
													<span className="sr-only">,</span>{" "}
													<span className="text-muted-foreground">
														{detail}
													</span>
												</Fragment>
											))}
										</span>
										{matched ? <ClientMatches count={matched} /> : null}
									</TableCell>
									<TableCell
										className={cn(bodyCell, "text-right tabular-nums")}
									>
										{formatPoints(take?.count ?? 0)}
									</TableCell>
									<TableCell
										className={cn(bodyCell, "text-right tabular-nums")}
									>
										{formatPoints(take?.points ?? 0)}
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</table>
			)}
		</section>
	);
}

/** a row on client history as the unit holds it: counts and occupations, never a client */
function ClientMatches({ count }: { count: RowClientCount }) {
	return (
		<div className="flex flex-col gap-1.5 pt-1.5">
			<span className="text-note text-muted-foreground">
				{count.clients === 0 ? (
					"No client of the unit matches it today."
				) : (
					<>
						<span className="font-semibold text-foreground">
							{count.clients === 1
								? "1 client"
								: `${formatPoints(count.clients)} clients`}
						</span>{" "}
						{count.clients === 1 ? "matches" : "match"} across the unit today,
						held by {agentCount(count.agents)}.
					</>
				)}
			</span>
			{count.occupations.length === 0 ? null : (
				<ul aria-label="Their occupations" className="flex flex-wrap gap-1">
					{count.occupations.map((job) => (
						<li className={occupationChip} key={job.occupation ?? ""}>
							{job.occupation ?? "No occupation"} {formatPoints(job.clients)}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
