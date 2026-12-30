import { ArrowRightIcon, TriangleAlertIcon } from "lucide-react";
import type {
	AgentListImportResult,
	NapImportResult,
	PoliciesIssuedImportResult,
	SeatDatesChanged,
} from "@/carrier/import.server";
import type { FrozenDisagreement, NapFigures } from "@/carrier/import-plan";
import type { NapProduct } from "@/carrier/nap";
import type { ReportType } from "@/carrier/report";
import { longDayLabel, shortDayLabel } from "@/components/agent/format";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@/components/ui/item";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
	caseCount,
	coverageLabel,
	monthYearLabel,
	pesoLabel,
	policyCount,
	REPORT_NAME,
} from "./format";

/** what one report's import answered, or that it never got an answer at all */
export type ImportOutcome =
	| { kind: "nap"; result: NapImportResult }
	| { kind: "agent-list"; result: AgentListImportResult }
	| { kind: "policies-issued"; result: PoliciesIssuedImportResult }
	/** the call threw: the worker was unreachable or refused the request */
	| { kind: "unsent"; report: ReportType };

/**
 * whether this outcome is for the results block. a completed import announces itself in the toast,
 * so what is left below is what she has to read or act on: a refusal, or an applied import carrying
 * codes, plans or a closed month with it. Policies Issued is confirmation end to end and never
 * qualifies. a card that does qualify still draws everything it draws — the finding is why the card
 * is there, and its counts are what the finding is read against.
 */
export function needsReading(outcome: ImportOutcome): boolean {
	switch (outcome.kind) {
		case "unsent":
			return true;
		case "policies-issued":
			return false;
		case "nap":
			return (
				!outcome.result.ok ||
				outcome.result.frozen.length > 0 ||
				outcome.result.unknownAgentCodes.length > 0 ||
				outcome.result.unclaimedProducts.length > 0
			);
		case "agent-list":
			return (
				!outcome.result.ok ||
				outcome.result.updated.length > 0 ||
				outcome.result.unknownAgentCodes.length > 0
			);
	}
}

/** the roster's display name for a carrier code, or nothing where it has no agent under it */
export type AgentNameLookup = (agentCode: string) => string | undefined;

export interface ImportOutcomesProps {
	outcomes: ImportOutcome[];
	/** takes the um to Team, ready to give this carrier code a seat */
	onOpenTeam: (agentCode: string) => void;
	/** takes the um to Plans, ready to add this carrier product under its own code */
	onAddPlan: (product: NapProduct) => void;
	/**
	 * names the agent a closed month's rows are attributed to. an import plan carries codes and only
	 * codes — a display name belongs to the roster — so the caller lends one and a code with no agent
	 * behind it reads as the code the file wrote
	 */
	agentName?: AgentNameLookup;
}

// through cn so the conformance gate sees these class names
// the caption role sits on the TableHeader row: TableHead re-merges with the plain cn,
// which reads an unregistered role as a colour and drops it against text-muted-foreground
const headCell = cn("px-5 text-muted-foreground");
const cell = cn("px-5 py-3 text-ui font-regular");
const codeCell = cn(cell, "font-mono");
// a figure column carries no weight of its own: `font-regular` is not a weight tailwind-merge knows,
// so two of them on one cell would both survive and the stylesheet's order would decide it
const figureCell = cn("px-5 py-3 text-right text-ui tabular-nums");
const card = cn(
	"flex flex-col gap-4 rounded-md bg-card p-5 shadow-(--ring-default)",
);

export function ImportOutcomes({
	outcomes,
	onOpenTeam,
	onAddPlan,
	agentName,
}: ImportOutcomesProps) {
	return (
		<div className="flex flex-col gap-4">
			{outcomes.map((outcome) => (
				<Outcome
					agentName={agentName}
					key={outcome.kind === "unsent" ? outcome.report : outcome.kind}
					onAddPlan={onAddPlan}
					onOpenTeam={onOpenTeam}
					outcome={outcome}
				/>
			))}
		</div>
	);
}

function Outcome({
	outcome,
	onOpenTeam,
	onAddPlan,
	agentName,
}: { outcome: ImportOutcome } & Omit<ImportOutcomesProps, "outcomes">) {
	switch (outcome.kind) {
		case "unsent":
			return (
				<Alert variant="destructive">
					<TriangleAlertIcon />
					<AlertTitle className="text-note font-semibold">
						{REPORT_NAME[outcome.report]} was not imported
					</AlertTitle>
					<AlertDescription>
						{/* the role goes on the child: AlertDescription's own text-sm survives cn and wins */}
						<span className="text-note">
							The request did not reach the server. Nothing was changed. Press
							Import again.
						</span>
					</AlertDescription>
				</Alert>
			);
		case "nap":
			return outcome.result.ok ? (
				<NapApplied
					agentName={agentName}
					onAddPlan={onAddPlan}
					onOpenTeam={onOpenTeam}
					result={outcome.result}
				/>
			) : (
				<StalePull
					newest={outcome.result.newest}
					pullDate={outcome.result.pullDate}
					report="NAP"
				/>
			);
		case "agent-list":
			return outcome.result.ok ? (
				<AgentListApplied onOpenTeam={onOpenTeam} result={outcome.result} />
			) : (
				<StalePull
					newest={outcome.result.newest}
					pullDate={outcome.result.pullDate}
					report="AGENT_LIST"
				/>
			);
		case "policies-issued":
			return (
				<section className={card}>
					<Heading
						detail={coverageLabel(outcome.result.coverage)}
						title="Policies Issued imported"
					/>
					<p className="text-note text-muted-foreground">
						Sum assured and modal premium stored for{" "}
						{policyCount(outcome.result.stored)}.
					</p>
				</section>
			);
	}
}

function Heading({ title, detail }: { title: string; detail: string }) {
	return (
		<div className="flex flex-wrap items-baseline gap-3">
			<h3 className="mr-auto font-display text-h4">{title}</h3>
			<span className="text-note text-muted-foreground">{detail}</span>
		</div>
	);
}

/** sales and roster pulls both refuse this way, and the message reads the same either way */
function StalePull({
	report,
	pullDate,
	newest,
}: {
	report: ReportType;
	pullDate: string;
	newest: string;
}) {
	return (
		<Alert variant="destructive">
			<TriangleAlertIcon />
			<AlertTitle className="text-note font-semibold">
				Import refused: this {REPORT_NAME[report]} file is older than the last
				pull
			</AlertTitle>
			<AlertDescription>
				<span className="text-note">
					This file is from {longDayLabel(pullDate)}. The last pull was{" "}
					{longDayLabel(newest)}. Nothing was imported.
				</span>
			</AlertDescription>
		</Alert>
	);
}

type NapApplied = Extract<NapImportResult, { ok: true }>;

function NapApplied({
	result,
	onOpenTeam,
	onAddPlan,
	agentName,
}: { result: NapApplied } & Omit<ImportOutcomesProps, "outcomes">) {
	const { added, updated, removed } = result.applied;
	return (
		<section className={card}>
			<Heading detail={coverageLabel(result.coverage)} title="NAP imported" />
			<p className="flex flex-wrap gap-x-3 text-note text-muted-foreground tabular-nums">
				<span>{policyCount(added.length)} added</span>{" "}
				<span>{updated.length} changed</span>{" "}
				<span>{removed.length} removed</span>
			</p>
			<PolicyGroups
				groups={[
					{ label: "Added", policyNumbers: added },
					{ label: "Changed", policyNumbers: updated },
					{ label: "Removed", policyNumbers: removed },
				]}
			/>
			<FrozenMonths agentName={agentName} frozen={result.frozen} />
			<UnknownCodes
				codes={result.unknownAgentCodes}
				onOpenTeam={onOpenTeam}
				report="NAP"
			/>
			<UnclaimedPlans
				onAddPlan={onAddPlan}
				products={result.unclaimedProducts}
			/>
		</section>
	);
}

function PolicyGroups({
	groups,
}: {
	groups: Array<{ label: string; policyNumbers: string[] }>;
}) {
	const filled = groups.filter((group) => group.policyNumbers.length > 0);
	if (filled.length === 0)
		return (
			<p className="text-note text-muted-foreground">
				No policy changed. The file agrees with what is stored.
			</p>
		);
	return (
		<Accordion
			className="overflow-hidden rounded-md frame"
			collapsible
			type="single"
		>
			{filled.map((group) => (
				<AccordionItem key={group.label} value={group.label}>
					<AccordionTrigger className="px-5">
						<span className="mr-auto text-ui font-semibold">{group.label}</span>
						<span className="text-note text-muted-foreground">
							{policyCount(group.policyNumbers.length)}
						</span>
					</AccordionTrigger>
					<AccordionContent className="px-0 pb-0">
						<Table aria-label={`${group.label} policies`}>
							<TableHeader className="bg-(--surface-muted) text-caption">
								<TableRow>
									<TableHead className={headCell}>Policy number</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{group.policyNumbers.map((policyNumber) => (
									<TableRow key={policyNumber}>
										<TableCell className={codeCell}>{policyNumber}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</AccordionContent>
				</AccordionItem>
			))}
		</Accordion>
	);
}

/** one disagreeing transaction, carrying the agent its month attributed it to */
type FrozenRow = FrozenDisagreement & { agentCode: string };

/**
 * the part a um will otherwise assume went through, so the month, the transactions and both sides'
 * figures are all on screen: without the figures she is told something differs but not whether it
 * differs by twenty pesos or two hundred thousand, which is what she decides to chase it on.
 */
function FrozenMonths({
	frozen,
	agentName,
}: {
	frozen: NapApplied["frozen"];
	agentName?: AgentNameLookup;
}) {
	const months = new Map<string, FrozenRow[]>();
	for (const entry of frozen) {
		const rows = months.get(entry.month) ?? [];
		for (const row of entry.disagreements)
			rows.push({ ...row, agentCode: entry.agentCode });
		months.set(entry.month, rows);
	}
	return (
		<>
			{[...months].map(([month, rows]) => {
				// policies, not rows: one policy lapsing and reversing is two lines and one policy
				const policies = new Set(rows.map((row) => row.policyNumber)).size;
				return (
					<div
						className="overflow-hidden rounded-md frame frame-strong"
						key={month}
					>
						<div className="flex items-start gap-2.5 p-5">
							<TriangleAlertIcon
								aria-hidden="true"
								className="size-4 shrink-0"
							/>
							<div className="flex flex-col gap-0.5">
								<h4 className="text-brand-lg">
									{monthYearLabel(month)} is closed
								</h4>
								<p className="text-note text-muted-foreground">
									{policyCount(policies)} in this file{" "}
									{policies === 1 ? "differs" : "differ"} from the stored
									figures. Nothing was changed.
								</p>
							</div>
						</div>
						<Table
							aria-label={`${monthYearLabel(month)} policies left unchanged`}
						>
							<TableHeader className="bg-(--surface-muted) text-caption">
								<TableRow>
									<TableHead className={headCell}>Policy number</TableHead>
									<TableHead className={headCell}>Agent</TableHead>
									<TableHead className={cn(headCell, "text-right")}>
										Stored API
									</TableHead>
									<TableHead className={cn(headCell, "text-right")}>
										API in file
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row) => (
									<TableRow
										key={`${row.agentCode}|${row.policyNumber}|${row.transactionDate}`}
									>
										<TableCell className={codeCell}>
											{row.policyNumber}
											{/* a lapse and the credit it reverses are two lines under one policy number */}
											<span className="block font-sans text-caption text-muted-foreground">
												{shortDayLabel(row.transactionDate)}
											</span>
										</TableCell>
										<AgentCell
											agentCode={row.agentCode}
											agentName={agentName}
										/>
										<FigureCell
											absent="Not stored"
											className="font-bold"
											figures={row.stored}
										/>
										<FigureCell
											absent="Not in file"
											className="font-regular text-muted-foreground"
											figures={row.inFile}
										/>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				);
			})}
		</>
	);
}

function AgentCell({
	agentCode,
	agentName,
}: {
	agentCode: string;
	agentName?: AgentNameLookup;
}) {
	const name = agentName?.(agentCode);
	return (
		<TableCell className={name ? cell : codeCell}>
			{name ?? agentCode}
		</TableCell>
	);
}

/**
 * one side of the comparison: the premium with the case count it credits beneath it, or the word
 * for a side that genuinely has none — a policy the file adds was never stored, and one the file
 * no longer carries is not in it. zero and negative are figures and read as figures.
 */
function FigureCell({
	figures,
	absent,
	className,
}: {
	figures: NapFigures | null;
	absent: string;
	className: string;
}) {
	if (figures === null)
		return (
			<TableCell
				className={cn(figureCell, "font-regular text-muted-foreground")}
			>
				{absent}
			</TableCell>
		);
	return (
		<TableCell className={cn(figureCell, className)}>
			{pesoLabel(figures.api)}
			<span className="block text-caption text-muted-foreground">
				{caseCount(figures.ccCredit)}
			</span>
		</TableCell>
	);
}

function UnknownCodes({
	codes,
	report,
	onOpenTeam,
}: {
	codes: string[];
	report: ReportType;
	onOpenTeam: (agentCode: string) => void;
}) {
	if (codes.length === 0) return null;
	return (
		<ItemGroup className="gap-2">
			{codes.map((code) => (
				<Item key={code} variant="outline">
					<ItemContent>
						<ItemTitle>
							<span className="text-ui">
								Agent code <span className="font-mono">{code}</span> is in the{" "}
								{REPORT_NAME[report]} file, but no agent on Team has it.
							</span>
						</ItemTitle>
					</ItemContent>
					<ItemActions>
						{/* the label carries the code: several bare "Open Team"s are unusable in a list */}
						<Button
							aria-label={`Open Team for ${code}`}
							onClick={() => onOpenTeam(code)}
							size="sm"
							type="button"
							variant="outline"
						>
							Open Team
						</Button>
					</ItemActions>
				</Item>
			))}
		</ItemGroup>
	);
}

function UnclaimedPlans({
	products,
	onAddPlan,
}: {
	products: NapProduct[];
	onAddPlan: (product: NapProduct) => void;
}) {
	if (products.length === 0) return null;
	return (
		<ItemGroup className="gap-2">
			{products.map((product) => (
				<Item key={product.contractTypeCode} variant="outline">
					<ItemContent>
						<ItemTitle>
							<span className="text-ui">
								Plan code{" "}
								<span className="font-mono">{product.contractTypeCode}</span> is
								in the NAP file, but no plan uses it.
							</span>
						</ItemTitle>
						<ItemDescription>
							<span className="text-note">{product.fullName}</span>
						</ItemDescription>
					</ItemContent>
					<ItemActions>
						<Button
							aria-label={`Add ${product.contractTypeCode} as plan`}
							onClick={() => onAddPlan(product)}
							size="sm"
							type="button"
							variant="outline"
						>
							Add as plan
						</Button>
					</ItemActions>
				</Item>
			))}
		</ItemGroup>
	);
}

type AgentListApplied = Extract<AgentListImportResult, { ok: true }>;

function AgentListApplied({
	result,
	onOpenTeam,
}: {
	result: AgentListApplied;
	onOpenTeam: (agentCode: string) => void;
}) {
	return (
		<section className={card}>
			<Heading
				detail={coverageLabel(result.coverage)}
				title="Agent List imported"
			/>
			{result.updated.length === 0 ? (
				<p className="text-note text-muted-foreground">
					No seat's dates moved. The file agrees with what is stored.
				</p>
			) : (
				<div className="overflow-hidden rounded-md frame">
					<Table aria-label="Seats whose dates moved">
						<TableHeader className="bg-(--surface-muted) text-caption">
							<TableRow>
								<TableHead className={headCell}>Agent code</TableHead>
								<TableHead className={headCell}>Appointed</TableHead>
								<TableHead className={headCell}>Terminated</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{result.updated.map((seat) => (
								<TableRow key={seat.agentCode}>
									<TableCell className={codeCell}>{seat.agentCode}</TableCell>
									<TableCell className={cell}>
										<DateMove move={seat.appointmentDate} />
									</TableCell>
									<TableCell className={cell}>
										<DateMove move={seat.terminationDate} />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			)}
			<UnknownCodes
				codes={result.unknownAgentCodes}
				onOpenTeam={onOpenTeam}
				report="AGENT_LIST"
			/>
		</section>
	);
}

/** what one date column moved from and to; a column the file agreed with has no move at all */
function DateMove({ move }: { move: SeatDatesChanged["terminationDate"] }) {
	if (!move) return <span className="text-muted-foreground">unchanged</span>;
	return (
		<span className="inline-flex items-center gap-1.5">
			<span className="text-muted-foreground">{dateText(move.from)}</span>{" "}
			<ArrowRightIcon
				aria-hidden="true"
				className="size-3.5 shrink-0 text-muted-foreground"
			/>
			<span className="sr-only">to</span> <span>{dateText(move.to)}</span>
		</span>
	);
}

const dateText = (date: string | null) => (date ? longDayLabel(date) : "none");
