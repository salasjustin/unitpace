import { CheckIcon, LogOutIcon } from "lucide-react";
import type { RecruitmentGroup } from "@/activity/funnels";
import {
	clockLabel,
	shortDayLabel,
	weekdayDayLabel,
} from "@/components/agent/format";
import { AuthCard } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type {
	MyJourney,
	MyJourneyGroup,
	MyJourneyItem,
} from "@/recruit/my-journey.server";
import { MeetingLink } from "./meeting-link";

export interface RecruitStatusProps {
	journey: MyJourney;
	onSignOut: () => void;
	className?: string;
}

/** what each group is, for a recruit who knows neither the jargon nor the process */
export const groupExplanations: Record<RecruitmentGroup, string> = {
	"career-preview":
		"A short session where the unit shows you what being a Pru Life UK agent involves.",
	application:
		"Your application for an insurance agent’s licence: a details form, and proof of your ID, TIN and SSS.",
	exam: "The insurance licensing exam. The papers it needs depend on how and where you take it.",
	"mtm-debriefing":
		"A debriefing session after the exam. Its fee is paid first, then you attend.",
	btc: "One of the fees on the way to your licence.",
	licensing: "The fee for your insurance agent’s licence.",
	"rop-1":
		"Part one of the Rookie On-Boarding Program: two training sessions, online or in person.",
	coding:
		"Pru Life UK appoints you and gives you your agent code. From then on, you’re an agent.",
};

const MORE = "More steps follow. Each one shows here as you get close.";
const FROM_PRU = "From Pru Life UK";

/**
 * a recruit's own status page, inside the signed-out frame: the groups up to the one they are on and
 * the two after it, the current one open. nothing on it names the recruit or who invited them
 */
export function RecruitStatus({
	journey,
	onSignOut,
	className,
}: RecruitStatusProps) {
	return (
		<AuthCard className={cn("gap-7", className)}>
			<h1 className="font-display text-h3">Where you are</h1>
			<ol className="flex flex-col gap-3">
				{journey.groups.map((group) => (
					<li key={group.id}>
						{group.state === "current" ? (
							<OpenGroup examRoute={journey.examRoute} group={group} />
						) : (
							<FoldedGroup group={group} />
						)}
					</li>
				))}
			</ol>
			{journey.more ? (
				<p className="pl-8 text-subtle text-muted-foreground">{MORE}</p>
			) : null}
			<Button
				className="h-10 self-start border-input px-3.5"
				onClick={onSignOut}
				type="button"
				variant="outline"
			>
				<LogOutIcon aria-hidden="true" data-icon="inline-start" />
				Sign out
			</Button>
		</AuthCard>
	);
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const mark = cn("flex h-5 w-5 shrink-0 items-center justify-center");
const explanation = cn("text-note text-muted-foreground");

function DoneMark() {
	return (
		<span className="grid size-4 place-items-center rounded-full bg-met text-white">
			<CheckIcon aria-hidden="true" className="size-2.5" strokeWidth={3} />
		</span>
	);
}

function OpenMark() {
	return <span className="block size-4 rounded-full shadow-(--ring-strong)" />;
}

function FoldedGroup({
	group,
}: {
	group: Extract<MyJourneyGroup, { state: "done" | "ahead" }>;
}) {
	const done = group.state === "done";
	const route =
		group.state === "done" && group.id === "career-preview" && group.via
			? careerPreviewVia[group.via]
			: null;
	return (
		<div className="flex items-start gap-3 py-3">
			{/* the meta beside the name says done in words; the mark is the same fact drawn */}
			<span aria-hidden="true" className={mark}>
				{done ? <DoneMark /> : <OpenMark />}
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<h2
					className={cn(
						"flex flex-wrap items-baseline gap-x-2 text-row-title",
						!done && "text-muted-foreground",
					)}
				>
					{group.name}
					{route === null ? null : (
						<>
							{" "}
							<span className="text-ui font-regular text-muted-foreground">
								{route}
							</span>
						</>
					)}
				</h2>
				<p className={explanation}>{groupExplanations[group.id]}</p>
			</div>
			<p className="shrink-0 text-note text-muted-foreground">
				{done ? doneMeta(group) : `${group.done} of ${group.total}`}
			</p>
		</div>
	);
}

/** how a done career preview was reached, as its step reads it */
export const careerPreviewVia = {
	session: "session",
	"table-top": "table top",
} as const;

function doneMeta(group: Extract<MyJourneyGroup, { state: "done" }>): string {
	const word = group.id === "coding" ? "coded" : "done";
	return group.doneOn === undefined
		? word
		: `${word} ${shortDayLabel(group.doneOn)}`;
}

function OpenGroup({
	group,
	examRoute,
}: {
	group: Extract<MyJourneyGroup, { state: "current" }>;
	examRoute: string | null;
}) {
	const route = group.id === "exam" ? examRoute : null;
	return (
		<section
			aria-labelledby={`group-${group.id}`}
			className="flex flex-col gap-2 py-2"
		>
			<div className="flex flex-col gap-0.5">
				<h2
					className="flex flex-wrap items-baseline gap-x-2.5 font-display text-large"
					id={`group-${group.id}`}
				>
					{group.name}
					{route === null ? null : (
						<>
							<span
								aria-hidden="true"
								className="text-ui font-regular text-muted-foreground"
							>
								·
							</span>
							<span className="sr-only">,</span>{" "}
							<span className="text-ui">{route}</span>
						</>
					)}
				</h2>
				<p className={explanation}>{groupExplanations[group.id]}</p>
			</div>
			<ul aria-label={group.name} className="flex flex-col">
				{group.items.map((item) => (
					<ItemRow item={item} key={item.name} />
				))}
			</ul>
		</section>
	);
}

function ItemRow({ item }: { item: MyJourneyItem }) {
	const done = item.state === "done";
	const current = item.state === "current";
	return (
		<li
			aria-current={current ? "step" : undefined}
			className="flex min-h-11 items-start gap-3 py-1"
		>
			<span className={mark}>
				{done ? (
					<span aria-label="Done" role="img">
						<DoneMark />
					</span>
				) : (
					<span aria-label="Not done yet" role="img">
						<OpenMark />
					</span>
				)}
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className={cn("text-ui", done && "font-regular")}>
					{item.name}
				</span>
				{item.scheduled ? (
					<Scheduled current={current} {...item.scheduled} />
				) : null}
			</span>
			{item.scheduled ? null : (
				<span
					className={cn(
						"shrink-0 text-note",
						done && "text-muted-foreground",
						current && "font-semibold",
						item.value && "font-mono",
					)}
				>
					{itemMeta(item)}
				</span>
			)}
		</li>
	);
}

/** the pair Pru Life UK itself settles: the recruit waits on it rather than doing it */
const fromPru = (item: MyJourneyItem) =>
	item.kind === "coded-on" || item.kind === "agent-code";

function itemMeta(item: MyJourneyItem): string {
	if (item.state === "done") {
		if (item.value) return item.value;
		return item.doneOn ? `Done ${shortDayLabel(item.doneOn)}` : "Done";
	}
	if (fromPru(item)) return FROM_PRU;
	if (item.state === "current" && item.kind === "payment") return "Due";
	return "Not yet";
}

/**
 * the session the recruit is down for, under the step it is for: when, then where, a line each, so
 * the page is the one they come back to for it
 */
function Scheduled({
	on,
	startsAt,
	place,
	meetingLink,
	current,
}: NonNullable<MyJourneyItem["scheduled"]> & { current: boolean }) {
	return (
		<span className="flex flex-col gap-0.5 text-note text-(--text-subtle)">
			<span className={cn(current && "font-semibold text-foreground")}>
				On <time dateTime={on}>{weekdayDayLabel(on)}</time>
				{startsAt === null ? null : `, ${clockLabel(startsAt)}`}
			</span>
			{place === null ? null : <span>{place}</span>}
			{meetingLink === null ? null : (
				<MeetingLink href={meetingLink} standalone />
			)}
		</span>
	);
}
