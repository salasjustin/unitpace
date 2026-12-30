import { Link } from "@tanstack/react-router";
import { CheckIcon } from "lucide-react";
import { CLIENT_STEPS, type ClientStep } from "@/activity/funnels";
import type { ClientPage, ClientPageMove } from "@/clients/clients.server";
import { CrumbTrail } from "@/components/um/crumb-trail";
import { cn } from "@/lib/utils";
import { ClientChips } from "./client-chips";
import { ClientDetailsSheet } from "./client-details-sheet";
import type { ClientDetailsEntry, WriteOutcome } from "./client-form-fields";
import { ClientStepSheet, MoveDate, MoveFacts } from "./client-step-sheet";
import { shortDateLineLabel } from "./format";

export interface ClientDetailProps {
	client: ClientPage;
	/** manila yyyy-mm-dd: the day every step sheet opens on, and the latest one it offers */
	today: string;
	/** the presentation: one submit, and it writes the details before the step */
	onPresent: (entry: {
		date: string;
		helpedBy?: string;
		details: ClientDetailsEntry;
	}) => Promise<WriteOutcome>;
	/** *Close* and *Submit*: each its own press on a step the client has not reached */
	onMove: (entry: { step: ClientStep; date: string }) => Promise<WriteOutcome>;
	onSaveDetails: (details: ClientDetailsEntry) => Promise<WriteOutcome>;
	onCorrectMove: (correction: {
		activityId: string;
		date: string;
		helpedBy?: string;
	}) => Promise<WriteOutcome>;
	onRemoveMove: (activityId: string) => Promise<WriteOutcome>;
	className?: string;
}

/**
 * one client and where they stand. their path is three steps — presented, closed, submitted — and
 * ends there: *Issued* is a unit figure from the prism import, which carries policy numbers and
 * agent codes and so can never be joined to an alias, and no agent screen offers or reads it
 * (plan/activity-record/brief.md §Clients and the sales funnel).
 *
 * every press is its own dated action on its own step, so nothing is recorded that the agent did
 * not press: a submission implies no presentation behind it. the status is derived from the moves,
 * which is why each write re-reads the page rather than reporting a step it only asked for.
 */
export function ClientDetail({
	client,
	today,
	onPresent,
	onMove,
	onSaveDetails,
	onCorrectMove,
	onRemoveMove,
	className,
}: ClientDetailProps) {
	const made = new Map(client.moves.map((move) => [move.step, move]));
	const rail: RailItem[] = [
		...(client.scheduledOn === null
			? []
			: [{ booking: client.scheduledOn } as const]),
		...CLIENT_STEPS.map((step) => ({ step, move: made.get(step) ?? null })),
	];
	// a step's own dot is filled once it is behind the client, and rings dark while it is the next
	// one to press — which is what the step before it says
	const behind = rail.map(isDone);

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<div className="flex flex-col gap-3">
				<CrumbTrail
					back={<Link to="/agent/clients">Clients</Link>}
					current={client.alias}
					heading={false}
				/>
				<div className="flex flex-col gap-1.5">
					<div className="flex items-start gap-1">
						{/* the page keeps its own heading beside the crumb: the edit press and the chips hang off it */}
						<h1 className="min-w-0 font-display text-h3">{client.alias}</h1>
						<ClientDetailsSheet client={client} onSaveDetails={onSaveDetails} />
					</div>
					<ClientChips occupation={client.occupation} warmth={client.warmth} />
					{client.referrerAlias === null ? null : (
						<p className="text-subtle text-(--text-subtle)">
							Referred by {client.referrerAlias}
						</p>
					)}
				</div>
			</div>

			<ol aria-label="Steps" className="flex flex-col rounded-lg bg-card p-4">
				{rail.map((item, at) => (
					<li className="flex gap-3" key={keyOf(item)}>
						{/* the rail is decoration: the step reads as its own word beside it */}
						<span aria-hidden="true" className="flex flex-col items-center">
							{/* a step still to press is a button, so its dot centres on the press, whose
							    height is the step sheet's min-h-11; a done step's sits on its title */}
							<span
								className={cn(
									"flex items-center",
									isDone(item) ? null : "min-h-11",
								)}
							>
								<Dot
									done={behind[at] === true}
									next={at === 0 || behind[at - 1] === true}
								/>
							</span>
							{at === rail.length - 1 ? null : (
								<span
									className={cn(
										"min-h-7 w-0.5 flex-1",
										behind[at] === true ? "bg-primary" : "bg-border",
									)}
								/>
							)}
						</span>
						<div
							className={cn(
								"flex min-w-0 flex-1 flex-col gap-0.5",
								at === rail.length - 1 ? null : "pb-5",
							)}
						>
							{"booking" in item ? (
								<>
									<span className="text-row-title">Scheduled</span>
									<span className="text-caption font-regular text-muted-foreground">
										{shortDateLineLabel(item.booking)}
									</span>
								</>
							) : (
								<StepContent
									client={client}
									item={item}
									onCorrectMove={onCorrectMove}
									onMove={onMove}
									onPresent={onPresent}
									onRemoveMove={onRemoveMove}
									today={today}
								/>
							)}
						</div>
					</li>
				))}
			</ol>
		</div>
	);
}

/** the booked meeting that started the client, then one item per step of their path */
type RailItem =
	| { readonly booking: string }
	| { step: ClientStep; move: ClientPageMove | null };

const isDone = (item: RailItem) => "booking" in item || item.move !== null;

const keyOf = (item: RailItem) => ("booking" in item ? "booking" : item.step);

function Dot({ done, next }: { done: boolean; next: boolean }) {
	if (done) {
		return (
			<span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary">
				<CheckIcon className="size-3.5 text-primary-foreground" />
			</span>
		);
	}
	return (
		<span
			className={cn(
				"size-6 shrink-0 rounded-full border-2 bg-card",
				next ? "border-primary" : "border-border",
			)}
		/>
	);
}

/**
 * a step, as either the press that records it or the day it happened. a move inside the open month
 * carries its own correction, which supersedes the original rather than erasing it; one whose
 * month has closed reads as the record it is
 */
function StepContent({
	client,
	item,
	today,
	onPresent,
	onMove,
	onCorrectMove,
	onRemoveMove,
}: {
	client: ClientPage;
	item: { step: ClientStep; move: ClientPageMove | null };
	today: string;
	onPresent: ClientDetailProps["onPresent"];
	onMove: ClientDetailProps["onMove"];
	onCorrectMove: ClientDetailProps["onCorrectMove"];
	onRemoveMove: ClientDetailProps["onRemoveMove"];
}) {
	const { step, move } = item;

	const sheet = (
		<ClientStepSheet
			client={client}
			move={move}
			onCorrectMove={onCorrectMove}
			onMove={onMove}
			onPresent={onPresent}
			onRemoveMove={onRemoveMove}
			step={step}
			today={today}
		/>
	);
	if (move === null) return sheet;
	return (
		<MoveFacts
			date={move.correctable ? sheet : <MoveDate date={move.date} />}
			helperName={helperNameOf(client, move.helpedBy)}
			step={step}
		/>
	);
}

/** a tag that is not the current um's — an older helper, or a um since replaced — reads as its code */
const helperNameOf = (client: ClientPage, agentCode: string | null) =>
	agentCode === null
		? null
		: client.um?.agentCode === agentCode
			? client.um.name
			: agentCode;
