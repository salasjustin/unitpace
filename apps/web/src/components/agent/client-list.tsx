import { Link } from "@tanstack/react-router";
import { FlagIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { useState } from "react";
import { CLIENT_STEPS } from "@/activity/funnels";
import type {
	ChallengeClientFilter,
	ClientChallengeChoice,
	ClientRowWorth,
} from "@/challenge/challenge-clients.server";
import type { ClientListRow, ClientStatus } from "@/clients/clients.server";
import { choicePill } from "@/components/form/choice-pill";
import { ScrollFade } from "@/components/scroll-fade";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { ClientChips } from "./client-chips";
import { formatPoints, shortDateLineLabel } from "./format";

export interface ClientListProps {
	/** the signed-in agent's own clients, newest first; nothing is re-sorted here */
	clients: ClientListRow[];
	/** their running challenges holding a row on client history; none draws no challenge to pick */
	challenges: ClientChallengeChoice[];
	/** the challenge picked and the clients it pays for, each with its rows; null is the whole list */
	filter: ChallengeClientFilter | null;
	/** a challenge picked, or null to go back to the whole list; the route holds it in the url */
	onChallenge: (challengeId: string | null) => void;
	className?: string;
}

/** the whole path a client can stand on, in order: a booked meeting leads the three steps */
const CLIENT_PATH = [
	"scheduled",
	...CLIENT_STEPS,
] as const satisfies readonly ClientStatus[];

/**
 * the word each status reads as. a local set rather than the sales funnel's step names: that list
 * carries *Approached*, which is nobody, and *Issued*, which is a unit figure and never a client
 */
const STATUS_LABEL: Record<ClientStatus, string> = {
	scheduled: "Scheduled",
	presented: "Presented",
	closed: "Closed",
	submitted: "Submitted",
};

/** which clients the list is narrowed to; every row while it is `all` */
type Showing = ClientStatus | "all";

/** a challenge's pill beside the statuses; no status carries a colon */
const challengeKey = (challengeId: string) => `challenge:${challengeId}`;

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const challengePill = cn(choicePill, "gap-1.5");
const row = cn(
	"flex min-h-16 items-center gap-3 px-3.5 py-3 no-underline outline-none",
	"hover:bg-muted hover:text-foreground focus-visible:shadow-(--ring-focus-inset)",
);

/** how many of the three steps a client has behind them; a scheduled meeting is none of them yet */
const stepsBehind = (status: ClientStatus) =>
	status === "scheduled" ? 0 : CLIENT_STEPS.indexOf(status) + 1;

/**
 * the agent's own clients and where each of them stands. the alias is the client: no phone, no
 * email, no birthday — the table holds none, and only the agent who logged one ever reads it
 * (plan/activity-record/brief.md §Clients and the sales funnel)
 */
export function ClientList({
	clients,
	challenges,
	filter,
	onChallenge,
	className,
}: ClientListProps) {
	const [showing, setShowing] = useState<Showing>("all");
	const howMany = new Map<ClientStatus, number>();
	for (const client of clients) {
		howMany.set(client.status, (howMany.get(client.status) ?? 0) + 1);
	}
	// a status all of them share selects what All already selects, so it goes rather than sitting dead
	const present = CLIENT_PATH.filter((status) => howMany.has(status));
	const narrowings = present.length < 2 ? [] : present;
	// a re-read can move the last client off the status in force; the list falls back to all of them
	const narrowed = showing !== "all" && howMany.has(showing) ? showing : "all";
	const shown =
		narrowed === "all"
			? clients
			: clients.filter((client) => client.status === narrowed);

	const pick = (next: string) => {
		const challenge = challenges.find((one) => challengeKey(one.id) === next);
		if (challenge) {
			onChallenge(challenge.id);
			return;
		}
		// radix clears a single group when its checked item is pressed again: a challenge stays
		// picked, and a status falls back to all
		if (next === "" && filter !== null) return;
		setShowing((next || "all") as Showing);
		if (filter !== null) onChallenge(null);
	};

	return (
		<div className={cn("flex flex-col gap-4", className)}>
			{/* the drawn screens carry no page title; the nav names the screen */}
			<h1 className="sr-only">Clients</h1>
			{clients.length === 0 ? (
				<Empty>
					<EmptyHeader>
						<EmptyTitle>
							{/* the role sits on a child: the vendored title's cn would drop it */}
							<span className="text-h4">No clients yet</span>
						</EmptyTitle>
						<EmptyDescription>
							<span className="text-subtle">
								Schedule an appointment on Home and the client you booked shows
								up here.
							</span>
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<>
					{narrowings.length === 0 && challenges.length === 0 ? null : (
						<ScrollFade
							axis="x"
							// the scrollport clips both axes: 2px of room keeps a chip focus ring whole
							className="p-0.5"
						>
							<ToggleGroup.Root
								aria-label="Which clients"
								className="flex gap-1.5"
								onValueChange={pick}
								type="single"
								value={
									filter === null ? narrowed : challengeKey(filter.challengeId)
								}
							>
								<ToggleGroup.Item className={choicePill} value="all">
									All {clients.length}
								</ToggleGroup.Item>
								{challenges.map((challenge) => (
									<ToggleGroup.Item
										className={challengePill}
										key={challenge.id}
										value={challengeKey(challenge.id)}
									>
										<FlagIcon aria-hidden="true" className="size-4" />
										{challenge.title}
									</ToggleGroup.Item>
								))}
								{narrowings.map((status) => (
									<ToggleGroup.Item
										className={choicePill}
										key={status}
										value={status}
									>
										{STATUS_LABEL[status]} {howMany.get(status)}
									</ToggleGroup.Item>
								))}
							</ToggleGroup.Root>
						</ScrollFade>
					)}
					{filter === null ? (
						<ClientRows clients={shown} />
					) : filter.clients.length === 0 ? (
						<p className="text-note text-muted-foreground">
							None of your clients fits {filter.title} today.
						</p>
					) : (
						<ClientRows clients={filter.clients} />
					)}
				</>
			)}
		</div>
	);
}

function ClientRows({
	clients,
}: {
	clients: (ClientListRow & { rows?: ClientRowWorth[] })[];
}) {
	return (
		<ul
			aria-label="Clients"
			// a row's own hover and focus grounds reach the card's corners, so they are clipped
			// to them; the focus ring is inset and survives that
			className="flex flex-col overflow-hidden rounded-lg bg-card"
		>
			{clients.map((client) => (
				<ClientRow client={client} key={client.id} worth={client.rows} />
			))}
		</ul>
	);
}

/** what one challenge row pays for this client: `30 pts when submitted`, `10 pts per 3 when presented` */
function worthLabel({ step, pointsEach, forEveryN }: ClientRowWorth): string {
	const points = `${formatPoints(pointsEach)} ${pointsEach === 1 ? "pt" : "pts"}`;
	const per =
		forEveryN === null || forEveryN === 1
			? ""
			: ` per ${formatPoints(forEveryN)}`;
	return `${points}${per} when ${step}`;
}

function ClientRow({
	client,
	worth,
}: {
	client: ClientListRow;
	/** the rows of the challenge picked that pay for this client; absent on the whole list */
	worth?: ClientRowWorth[];
}) {
	const behind = stepsBehind(client.status);
	// the booking answers for a client still to be seen; past that it is the day the step happened
	const dated =
		client.status === "scheduled" ? client.scheduledOn : client.movedOn;

	return (
		<li className="border-border border-b last:border-b-0">
			{/* the row does nothing else, so the whole of it opens the client rather than the alias
			    alone leaving a 20px target under a 64px row */}
			<Link
				className={row}
				params={{ clientId: client.id }}
				to="/agent/clients/$clientId"
			>
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					<span className="truncate text-row-title">{client.alias}</span>
					<ClientChips occupation={client.occupation} warmth={client.warmth} />
					{worth === undefined ? null : (
						<span className="flex flex-wrap gap-x-3 text-caption font-semibold">
							{worth.map((one) => (
								<span key={one.rowId}>{worthLabel(one)}</span>
							))}
						</span>
					)}
					{/* hidden: the status beside it is the same three steps as a word */}
					<span aria-hidden="true" className="mt-0.5 flex gap-(--space-3)">
						{CLIENT_STEPS.map((step, index) => (
							<span
								className={cn(
									"h-1 w-7 rounded-(--radius-4)",
									index < behind ? "bg-primary" : "bg-border",
								)}
								key={step}
							/>
						))}
					</span>
				</div>
				<div className="flex shrink-0 flex-col items-end gap-0.5">
					<span className="text-caption font-semibold">
						{STATUS_LABEL[client.status]}
					</span>
					{dated === null ? null : (
						<span className="text-caption font-regular text-muted-foreground">
							{shortDateLineLabel(dated)}
						</span>
					)}
				</div>
			</Link>
		</li>
	);
}
