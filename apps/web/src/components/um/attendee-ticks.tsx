import { SearchIcon } from "lucide-react";
import { type RefObject, useId, useState } from "react";
import type { CatalogueVariant } from "@/activity/catalogue.server";
import { FieldMessage } from "@/components/form/field-message";
import { ScrollFade } from "@/components/scroll-fade";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import type { HelperChoice } from "@/team/helper-choices";

/** the press the sheet turns down itself: an event nobody attended is not an event */
const NOBODY_TICKED = "Tick who was there before you save.";

/**
 * a press over the whole list, as the board draws the pair. the whole unit is the common case for a
 * unit GC, so it is one press rather than forty
 */
const LIST_PRESS = cn(
	"min-h-11 shrink-0 rounded-md border border-input bg-card px-3 text-ui outline-none",
	"hover:bg-muted focus-visible:shadow-(--ring-focus) pointer-fine:min-h-9",
);

/**
 * one seat in the tick list. the whole row is the label, so the name is as much of a target as the
 * box; the focus ring is inset, since a full-width row inside a clipped scroller loses an outer one
 */
const TICK_ROW = cn(
	"flex min-h-12 w-full items-center gap-3 px-3 py-2 text-ui",
	"hover:bg-muted has-[:focus-visible]:shadow-(--ring-focus-inset)",
);

/**
 * one of the attendee's own ticks, under the row it belongs to. chosen reads as the solid fill the
 * axis pills use, so the sheet carries one selected treatment throughout
 */
const OWN_TICK = cn(
	"inline-flex min-h-11 items-center rounded-pill border border-input bg-card px-3.5 text-ui outline-none pointer-fine:min-h-10",
	"hover:bg-muted has-[:focus-visible]:shadow-(--ring-focus) has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground",
);

export interface AttendeeTicksProps {
	/** the whole unit in force today, the um among them, in the alphabet the read gives them */
	attendees: HelperChoice[];
	/**
	 * the variants that are the attendee's own rather than the room's — every variant on a named
	 * axis. *shared my learnings* is the one the catalogue holds today; a later one lands here by
	 * itself, since the split is the axis having a name and not a variant id
	 */
	ownVariants: CatalogueVariant[];
	/** who is ticked, each against their own variant ids */
	ticked: ReadonlyMap<string, readonly string[]>;
	onTick: (agentCode: string, on: boolean) => void;
	onOwnVariant: (agentCode: string, variantId: string, on: boolean) => void;
	/** the whole unit at once, or none of it — both whatever the search box holds */
	onEveryone: (on: boolean) => void;
	/** the press was held for want of a tick, so the list carries the reason */
	heldId?: string;
	/** where a held press puts the focus: the first row the list is drawing */
	firstRow?: RefObject<HTMLInputElement | null>;
	/** the list's own name; a unit event asks who was there, a challenge who is in it */
	label?: string;
}

/**
 * who was in the room. forty licensed seats is a list to search rather than scroll and never a
 * wrapping pill row, so a search box sits over a bounded region that scrolls inside itself while
 * the press below it stays put (ticket t10). a ticked row is exempt from the filter: a tick can
 * never persist behind a row the list has stopped drawing.
 */
export function AttendeeTicks({
	attendees,
	ownVariants,
	ticked,
	onTick,
	onOwnVariant,
	onEveryone,
	heldId,
	firstRow,
	label = "Who was there",
}: AttendeeTicksProps) {
	const idBase = useId();
	const labelId = `${idBase}-label`;
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const shown = attendees.filter(
		(choice) =>
			ticked.has(choice.agentCode) ||
			choice.name.toLowerCase().includes(needle),
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2 short:flex-none">
			<div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
				<span className="text-label" id={labelId}>
					{label}
				</span>
				{/* mounted already holding a count, so what speaks is a change to it — which is what
				    the two presses beside it make without touching a box anyone is looking at */}
				<span
					className="text-caption font-regular text-muted-foreground"
					role="status"
				>
					{ticked.size} of {attendees.length} ticked
				</span>
				<span className="ml-auto flex gap-1.5">
					<button
						className={LIST_PRESS}
						onClick={() => onEveryone(true)}
						type="button"
					>
						Everyone
					</button>
					<button
						className={LIST_PRESS}
						onClick={() => onEveryone(false)}
						type="button"
					>
						Clear
					</button>
				</span>
			</div>
			{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
			<div className="empty:sr-only" role="alert">
				{heldId === undefined ? null : (
					<FieldMessage id={heldId}>{NOBODY_TICKED}</FieldMessage>
				)}
			</div>
			<InputGroup className="h-11 shrink-0">
				<InputGroupAddon>
					<SearchIcon aria-hidden="true" />
				</InputGroupAddon>
				<InputGroupInput
					aria-label="Find an agent"
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={(event) => {
						// the box would submit the form on Enter; the filter is live and has nothing to send
						if (event.key === "Enter") event.preventDefault();
					}}
					placeholder="Search a name"
					// the browser's own clear, and a keyboard whose return key reads Search
					type="search"
					value={query}
				/>
			</InputGroup>
			{/* a short viewport has no room to give the list, so it stops growing and the sheet body
			    becomes the one scroller: a second one there strands the press below the fold */}
			<ScrollFade
				aria-labelledby={labelId}
				className="min-h-24 flex-1 rounded-md shadow-(--ring-default) short:flex-none"
				role="group"
			>
				{shown.map((choice, at) => {
					const own = ticked.get(choice.agentCode);
					const nameId = `${idBase}-${choice.agentCode}`;
					return (
						<div
							className="not-last:shadow-(--divider-bottom)"
							key={choice.agentCode}
						>
							<label className={TICK_ROW}>
								<input
									checked={own !== undefined}
									className="size-4.5 shrink-0 accent-primary"
									onChange={(event) =>
										onTick(choice.agentCode, event.target.checked)
									}
									ref={at === 0 ? firstRow : undefined}
									type="checkbox"
								/>
								<span className="min-w-0 flex-1" id={nameId}>
									{choice.name}
								</span>
							</label>
							{own === undefined || ownVariants.length === 0 ? null : (
								<div className="flex flex-wrap gap-1.5 px-3 pb-2.5">
									{ownVariants.map((variant) => {
										const variantId = `${nameId}-${variant.id}`;
										return (
											<label className={OWN_TICK} key={variant.id}>
												<input
													// forty rows of one word: what names each is the row
													// it sits under, which is drawn right there. pointing
													// at both nodes beats a second copy of either string
													aria-labelledby={`${nameId} ${variantId}`}
													checked={own.includes(variant.id)}
													className="sr-only"
													onChange={(event) =>
														onOwnVariant(
															choice.agentCode,
															variant.id,
															event.target.checked,
														)
													}
													type="checkbox"
												/>
												<span id={variantId}>{variant.name}</span>
											</label>
										);
									})}
								</div>
							)}
						</div>
					);
				})}
				{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
				<div role="status">
					{shown.length === 0 ? (
						<p className="px-3 py-3.5 text-note text-muted-foreground">
							No one matches that search.
						</p>
					) : null}
				</div>
			</ScrollFade>
		</div>
	);
}
