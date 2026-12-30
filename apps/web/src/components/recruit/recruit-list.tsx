import {
	ArrowDownIcon,
	ArrowUpDownIcon,
	ArrowUpIcon,
	ChevronRightIcon,
} from "lucide-react";
import { Slot } from "radix-ui";
import { type ReactElement, type ReactNode, useState } from "react";
import { RECRUITMENT_STEPS } from "@/activity/funnels";
import { shortDayLabel } from "@/components/agent/format";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { RecruitRow } from "@/recruit/recruit-record.server";

export interface RecruitListProps<Row extends RecruitRow = RecruitRow> {
	/** every recruit signed up or added by hand, newest first, as the read gives them */
	recruits: Row[];
	/** manila yyyy-mm-dd: *coded this month* reads off its month */
	today: string;
	/** a recruit's own link, carrying their name and where it goes, so this stays router-free; without it a row opens nothing */
	recruitLink?: (recruit: Row) => ReactElement;
	/** what *Now at* reads in place of the next step's name */
	nowAt?: (recruit: Row) => ReactNode;
	/** a press at the row's end, in place of the link's chevron; a row given a link takes none */
	rowAction?: (recruit: Row) => ReactNode;
	/** a press for the whole list, drawn at the summary's end */
	action?: ReactNode;
	/** false where the viewer invited every recruit listed, so naming the inviter says nothing */
	showInviter?: boolean;
	/** the caller's own heading: the summary then sits beside it on one line, close to the table */
	heading?: ReactNode;
	className?: string;
}

/** arrival is the order the read gives; the sort never returns to it once pressed */
type Order = "arrival" | "most" | "least";

const NEXT_ORDER: Record<Order, Exclude<Order, "arrival">> = {
	arrival: "most",
	most: "least",
	least: "most",
};

const SORT_NAME: Record<Order, string> = {
	arrival: "Progress, unsorted. Sort most first",
	most: "Progress, most first. Sort least first",
	least: "Progress, least first. Sort most first",
};

const isCoded = (recruit: RecruitRow) => recruit.codedOn !== null;

const progressOf = (recruit: RecruitRow) =>
	isCoded(recruit) ? 1 : recruit.total === 0 ? 0 : recruit.done / recruit.total;

// array sort is stable, so recruits level on progress keep arrival order
const ordered = <Row extends RecruitRow>(recruits: Row[], order: Order) =>
	order === "arrival"
		? recruits
		: [...recruits].sort((a, b) =>
				order === "most"
					? progressOf(b) - progressOf(a)
					: progressOf(a) - progressOf(b),
			);

/** the line under the heading: who is still walking the journey, and who was coded this month */
export function summaryOf(recruits: RecruitRow[], today: string): string {
	const month = today.slice(0, 7);
	const coded = recruits.filter(isCoded);
	const inProgress = recruits.length - coded.length;
	const codedThisMonth = coded.filter((recruit) =>
		recruit.codedOn?.startsWith(month),
	).length;
	const parts = [
		inProgress > 0 ? `${inProgress} in progress` : null,
		codedThisMonth > 0 ? `${codedThisMonth} coded this month` : null,
	].filter((part) => part !== null);
	return parts.length > 0 ? parts.join(", ") : `${coded.length} coded`;
}

const groupName = new Map<string, string>(
	RECRUITMENT_STEPS.map((step) => [step.id, step.name]),
);

// one track list on the table, which the head and every row take as a subgrid, so an auto track
// sizes to its widest cell in any row and no row shifts its columns; the inviter's track and the
// trailing one, a chevron or a row's press, come and go with the props.
// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const grid = cn("md:grid md:gap-x-3");

const subgridRow = cn(
	"md:col-span-full md:grid md:grid-cols-subgrid md:items-center md:gap-3",
);

const tracks = {
	inviterTrailing: cn(
		"md:grid-cols-[minmax(0,13fr)_minmax(0,11fr)_minmax(0,8fr)_minmax(0,13fr)_minmax(0,10fr)_auto]",
	),
	inviter: cn(
		"md:grid-cols-[minmax(0,13fr)_minmax(0,11fr)_minmax(0,8fr)_minmax(0,13fr)_minmax(0,10fr)]",
	),
	trailing: cn(
		"md:grid-cols-[minmax(0,13fr)_minmax(0,8fr)_minmax(0,13fr)_minmax(0,10fr)_auto]",
	),
	plain: cn(
		"md:grid-cols-[minmax(0,13fr)_minmax(0,8fr)_minmax(0,13fr)_minmax(0,10fr)]",
	),
};

const columnsFor = (showInviter: boolean, trailing: boolean) =>
	cn(
		grid,
		showInviter
			? trailing
				? tracks.inviterTrailing
				: tracks.inviter
			: trailing
				? tracks.trailing
				: tracks.plain,
	);

const bar = cn(
	"rounded-(--radius-track) [&>[data-slot=progress-indicator]]:bg-(--slate-700)",
);

const codedBar = cn("[&>[data-slot=progress-indicator]]:bg-met");

const sortIcon = cn("size-3.5");

/**
 * recruits: where each stands on the journey, and each opening their page when given a link. from md up
 * the progress head sorts them by how far along they are
 */
export function RecruitList<Row extends RecruitRow>({
	recruits,
	today,
	recruitLink,
	nowAt,
	rowAction,
	action,
	showInviter = true,
	heading,
	className,
}: RecruitListProps<Row>) {
	const [order, setOrder] = useState<Order>("arrival");
	const trailing = recruitLink !== undefined || rowAction !== undefined;
	const columns = columnsFor(showInviter, trailing);
	const summary = (
		<p className="text-ui font-regular text-muted-foreground">
			{summaryOf(recruits, today)}
		</p>
	);

	if (recruits.length === 0) {
		const empty = (
			<p className="text-ui text-muted-foreground">No recruits yet.</p>
		);
		return action === undefined ? (
			<div className={className}>{empty}</div>
		) : (
			<div className={cn("flex flex-col items-start gap-3", className)}>
				{action}
				{empty}
			</div>
		);
	}

	return (
		<div
			className={cn(
				"flex flex-col",
				heading === undefined ? "gap-4" : "gap-2",
				className,
			)}
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				{heading === undefined ? (
					summary
				) : (
					<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
						{heading}
						{summary}
					</div>
				)}
				{action}
			</div>

			<section
				aria-label="Recruits"
				className={cn(columns, "overflow-hidden rounded-lg bg-card frame")}
			>
				{/* the rows name each value for the reader; the head words are the eye's alone, and only the sort is reachable */}
				<div
					className={cn(
						subgridRow,
						"hidden bg-(--surface-muted) px-5 py-2.5 text-caption text-muted-foreground shadow-(--divider-bottom)",
					)}
				>
					<span aria-hidden="true">Recruit</span>
					{showInviter ? <span aria-hidden="true">Invited by</span> : null}
					<span aria-hidden="true">Signed up</span>
					<span aria-hidden="true">Now at</span>
					<span className="flex items-center gap-1">
						<span aria-hidden="true">Progress</span>
						<SortButton
							onPress={() => setOrder(NEXT_ORDER[order])}
							order={order}
						/>
					</span>
					{trailing ? <span /> : null}
				</div>
				<ul
					aria-label="Recruits"
					className="md:col-span-full md:grid md:grid-cols-subgrid"
				>
					{ordered(recruits, order).map((recruit) => (
						<RecruitRowItem
							action={rowAction?.(recruit)}
							key={recruit.id}
							link={recruitLink?.(recruit)}
							nowAt={nowAt?.(recruit)}
							recruit={recruit}
							showInviter={showInviter}
						/>
					))}
				</ul>
			</section>
		</div>
	);
}

/** the name carries the order and the next press; the arrow draws the same */
function SortButton({ order, onPress }: { order: Order; onPress: () => void }) {
	return (
		<button
			aria-label={SORT_NAME[order]}
			aria-pressed={order !== "arrival"}
			className="relative -my-1 inline-flex size-6 items-center justify-center rounded-md outline-none after:absolute after:-inset-2.5 focus-visible:shadow-(--ring-focus)"
			onClick={onPress}
			type="button"
		>
			{order === "most" ? (
				<ArrowDownIcon aria-hidden="true" className={sortIcon} />
			) : order === "least" ? (
				<ArrowUpIcon aria-hidden="true" className={sortIcon} />
			) : (
				<ArrowUpDownIcon
					aria-hidden="true"
					className={cn(sortIcon, "text-(--slate-300)")}
				/>
			)}
		</button>
	);
}

const VIA: Record<RecruitRow["via"], string> = {
	link: "via their link",
	qr: "via their QR",
	added: "added by hand",
};

// with the inviter gone, "their" would read as the recruit's own link
const VIA_BARE: Record<RecruitRow["via"], string> = {
	link: "via link",
	qr: "via QR",
	added: "added by hand",
};

const name = cn("text-ui font-semibold");

const pill = cn(
	"rounded-pill bg-secondary px-2 py-px text-tab font-semibold text-(--text-subtle)",
);

/** a record added by hand holds no sign-in to wait on, so it says that rather than *hasn't signed in* */
export function StandingPill({
	recruit,
}: {
	recruit: Pick<RecruitRow, "onApp" | "signedIn">;
}) {
	if (!recruit.onApp) return <span className={pill}>not on the app</span>;
	if (!recruit.signedIn)
		return <span className={pill}>hasn’t signed in yet</span>;
	return null;
}

function RecruitRowItem({
	recruit,
	link,
	nowAt,
	action,
	showInviter,
}: {
	recruit: RecruitRow;
	link: ReactElement | undefined;
	nowAt: ReactNode;
	action: ReactNode;
	showInviter: boolean;
}) {
	return (
		<li
			className={cn(
				subgridRow,
				"flex min-h-16 flex-col gap-1.5 px-5 py-3 not-last:shadow-(--divider-bottom) md:py-2",
				link &&
					"relative has-[:focus-visible]:shadow-(--ring-focus-inset) hover:bg-muted",
			)}
		>
			<span className="flex min-w-0 flex-col">
				<span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
					{link ? (
						// the link covers the row, so the whole line is the target
						<Slot.Root
							className={cn(
								name,
								"no-underline outline-none after:absolute after:inset-0",
							)}
						>
							{link}
						</Slot.Root>
					) : (
						<span className={name}>{recruit.name}</span>
					)}
					<StandingPill recruit={recruit} />
				</span>
				{recruit.email === null ? null : (
					<span className="truncate text-caption font-regular text-muted-foreground">
						{recruit.email}
					</span>
				)}
			</span>

			{showInviter ? (
				<span className="flex min-w-0 flex-col text-note">
					<span>
						<span className="md:sr-only">Invited by </span>
						{recruit.invitedBy.name}
					</span>
					<span className="text-caption font-regular text-muted-foreground">
						{VIA[recruit.via]}
					</span>
				</span>
			) : null}

			<span className="flex min-w-0 flex-col">
				<span className="text-note text-(--text-subtle)">
					<span className="md:sr-only">
						{recruit.via === "added" ? "Added" : "Signed up"}{" "}
					</span>
					<time dateTime={recruit.signedUpOn}>
						{shortDayLabel(recruit.signedUpOn)}
					</time>
				</span>
				{showInviter ? null : (
					<span className="text-caption font-regular text-muted-foreground">
						{VIA_BARE[recruit.via]}
					</span>
				)}
			</span>

			<span className="flex min-w-0 flex-col">
				{recruit.codedOn !== null ? (
					<>
						<span className="text-ui text-met">Coded</span>
						<span className="text-caption font-regular text-muted-foreground">
							appointed{" "}
							<time dateTime={recruit.codedOn}>
								{shortDayLabel(recruit.codedOn)}
							</time>
						</span>
					</>
				) : (
					<>
						<span className="text-ui">
							<span className="md:sr-only">Now at </span>
							{nowAt ?? recruit.nextItem?.name}
						</span>
						<span className="text-caption font-regular text-muted-foreground">
							{groupName.get(recruit.currentGroup)}
						</span>
					</>
				)}
			</span>

			<span className="flex flex-col gap-1">
				<span className="text-note font-medium tabular-nums">
					{recruit.done} of {recruit.total}
					<span className="sr-only"> done</span>
				</span>
				{/* the figures carry the reading; the bar is the same fact drawn */}
				<Progress
					aria-hidden="true"
					className={cn(bar, isCoded(recruit) && codedBar)}
					value={recruit.total === 0 ? 0 : (recruit.done / recruit.total) * 100}
				/>
			</span>

			{link ? (
				<ChevronRightIcon
					aria-hidden="true"
					className="size-4 text-(--text-placeholder) max-md:hidden"
				/>
			) : action ? (
				<span className="flex justify-end">{action}</span>
			) : null}
		</li>
	);
}
