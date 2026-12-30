import {
	CheckIcon,
	ChevronRightIcon,
	EyeIcon,
	FileSpreadsheetIcon,
	PlusIcon,
	Trash2Icon,
	TriangleAlertIcon,
	UploadIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { type Accept, useDropzone } from "react-dropzone";
import { toast } from "sonner";
import type { Identified, IdentifyResult } from "@/carrier/identify";
import type { ImportContext } from "@/carrier/import-context.server";
import type { NapProduct } from "@/carrier/nap";
import type { ReportType } from "@/carrier/report";
import { longDayLabel } from "@/components/agent/format";
import { dangerGhost, dangerSolid } from "@/components/danger-press";
import { FieldMessage } from "@/components/form/field-message";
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
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import {
	type Draft,
	newAgents,
	newProducts,
	stage,
	stagedReads,
	unstage,
} from "./draft";
import { type BlockingIssues, checkDraft } from "./draft-check";
import {
	type CoverageSpread,
	type DateDisagreement,
	dateDisagreements,
	type FileState,
	isIdentified,
	isNap,
	isPoliciesIssued,
	REPORTS_IN_ORDER,
	type UnreportedPolicy,
	unreportedByNap,
} from "./dropped-files";
import {
	agentsAddedHeading,
	COVERAGE_DIFFERS_HEADING,
	coverageLabel,
	coverageOverlapNote,
	datesDifferHeading,
	fileSizeLabel,
	importedToast,
	keptSinceLabel,
	moveToSlotLabel,
	NOT_KEPT,
	policyCount,
	productsAddedHeading,
	REPORT_NAME,
	rowCount,
	SAVE_AGAIN,
	SAVE_DID_NOT_START,
	SLOTS_TAIL,
	saveNeedsFiles,
	savingStepLabel,
	unreportedHeading,
	wrongSlotMessage,
} from "./format";
import {
	type AgentNameLookup,
	ImportOutcomes,
	needsReading,
} from "./import-outcome";
import {
	ListDialog,
	ListFooter,
	ListScroll,
	listCell,
	listCodeCell,
	listHeadCell,
	listHeader,
} from "./list-dialog";
import { NewAgentsDialog } from "./new-agents-dialog";
import { NewProductsDialog } from "./new-products-dialog";
import { runSave, type SaveCalls, type SaveRun } from "./save";
import { useDraft } from "./use-draft";

export interface UpdatePanelProps {
	/** what the app already holds, re-read by the route's loader on every visit */
	context: ImportContext;
	/** throws on a workbook that cannot be opened at all — that throw is the `unopenable` state */
	onRead: (file: File) => Promise<IdentifyResult>;
	calls: SaveCalls;
	/** takes the um to Team, ready to give this carrier code a seat */
	onOpenTeam: (agentCode: string) => void;
	/** takes the um to Plans, ready to add this carrier product under its own code */
	onAddPlan: (product: NapProduct) => void;
	/**
	 * the run that just finished, once per press. fired on every return, complete or not — a run
	 * that only got halfway still moved rows, and the loader is the only thing that knows what the
	 * app now holds. one call after the sequence rather than one per endpoint: re-reading between
	 * steps would move `context` under a Save still in flight
	 */
	onSaved?: (run: SaveRun) => void;
	/** names the agent behind a carrier code in a closed month's comparison; see ImportOutcomesProps */
	agentName?: AgentNameLookup;
	className?: string;
}

/** the staged file's own name and size, as the draft keeps them */
type StagedFile = { name: string; size: number };

/** what one report is holding on the draft: the read Save will send, off the workbook it came from */
type StagedSlot = { read: Identified; file?: StagedFile };

/**
 * the read is what makes a slot filled, never the file beside it. `stage` and `unstage` write and
 * delete the pair together, but `loadDraft` casts what indexeddb hands back without validating it,
 * so a draft persisted by an earlier build is a third source the pair is not guaranteed across. led
 * by `files`, a read whose name went missing would draw an empty slot offering *Choose file* while
 * Save imported it regardless — `stagedReads` reads `staged` alone
 */
function stagedIn(
	draft: Draft | null,
	report: ReportType,
): StagedSlot | undefined {
	const read = draft?.staged[report];
	return read ? { read, file: draft?.files[report] } : undefined;
}

/** what one slot is doing that the draft does not already say */
type SlotState =
	| { kind: "reading"; name: string }
	/** read cleanly, but for another report than the slot she dropped it on */
	| { kind: "wrong-slot"; name: string; size: number; read: Identified }
	| { kind: "failed"; name: string; failure: FileFailure };

type WrongSlot = Extract<SlotState, { kind: "wrong-slot" }>;

/** the one overlay the screen has open, if any */
type Overlay = "agents" | "products" | "dates" | "unreported" | "discard";

// through cn so the conformance gate sees these class names
const heldRowPress = cn("aria-disabled:opacity-(--overlay-disabled)");
/** every press on this screen: full width at touch height on a phone, its own size above that */
const phonePress = cn("h-(--control-h-phone) w-full sm:w-auto");

/** one .xlsx per slot, which is also the filter the slot's own file dialog opens with */
const XLSX: Accept = {
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
		".xlsx",
	],
};

/** the um's import, from the three slots she drops files on to the Save that writes them */
export function UpdatePanel({
	context,
	onRead,
	calls,
	onOpenTeam,
	onAddPlan,
	onSaved,
	agentName,
	className,
}: UpdatePanelProps) {
	const { draft, loading, kept, set, clear } = useDraft();
	const [slots, setSlots] = useState<Partial<Record<ReportType, SlotState>>>(
		{},
	);
	const [overlay, setOverlay] = useState<Overlay | null>(null);
	useFocusReturn(overlay !== null);
	const [step, setStep] = useState<ReportType | "choices" | null>(null);
	const [run, setRun] = useState<SaveRun | null>(null);
	const results = useRef<HTMLElement>(null);

	// a read can land while another slot is still parsing its own workbook, so every edit builds on
	// the freshest draft rather than the one its render closed over
	const latest = useRef(draft);
	latest.current = draft;

	// the run that just finished is the state that earns the move, and `run` is a fresh object once
	// per press — so this fires on the render the outcomes arrive in and on no other. a run nothing
	// survived the filter on draws no section at all, and the ref is null: the toast is the report
	useEffect(() => {
		if (run) results.current?.focus();
	}, [run]);

	const saving = step !== null;

	function keep(made: Draft) {
		latest.current = made;
		set(made);
	}

	/** a read into the report it belongs to, taken off whichever slot it landed on */
	function stageInto(read: Identified, file: StagedFile, from: ReportType) {
		keep(stage(latest.current, read, file));
		setSlots((held) => {
			const next = { ...held };
			delete next[from];
			delete next[read.report];
			return next;
		});
	}

	function remove(report: ReportType) {
		setSlots((held) => {
			const next = { ...held };
			delete next[report];
			return next;
		});
		const held = latest.current;
		if (held?.staged[report]) keep(unstage(held, report));
	}

	async function choose(slot: ReportType, file: File) {
		// a file taken after a run starts a fresh import: those outcomes describe a run this file
		// has no part in
		setRun(null);
		setSlots((held) => ({
			...held,
			[slot]: { kind: "reading", name: file.name },
		}));
		const result: FileState = await onRead(file).catch(
			() => ({ ok: false, reason: "unopenable" }) as const,
		);
		if (!isIdentified(result)) {
			setSlots((held) => ({
				...held,
				[slot]: { kind: "failed", name: file.name, failure: result },
			}));
			return;
		}
		if (result.report !== slot) {
			setSlots((held) => ({
				...held,
				[slot]: {
					kind: "wrong-slot",
					name: file.name,
					size: file.size,
					read: result,
				},
			}));
			return;
		}
		stageInto(result, file, slot);
	}

	async function save() {
		const held = latest.current;
		if (!held || saving) return;
		setRun(null);
		// the step line reads off the calls as they go out, which keeps `runSave` free of react and
		// `SaveCalls` free of a progress channel only the screen wants
		const answered = await runSave(held, context, {
			saveChoices: (data) => {
				setStep("choices");
				return calls.saveChoices(data);
			},
			importAgentList: (data) => {
				setStep("AGENT_LIST");
				return calls.importAgentList(data);
			},
			importNap: (data) => {
				setStep("NAP");
				return calls.importNap(data);
			},
			importPoliciesIssued: (data) => {
				setStep("POLICIES_ISSUED");
				return calls.importPoliciesIssued(data);
			},
		});
		setStep(null);
		setRun(answered);
		if (answered.complete) {
			// the draft going takes the Review section and the press with it, so there is no control
			// left to report at — the toast is what stands in for it
			clear();
			const said = importedToast(answered.outcomes);
			if (said) toast.success(said.title, { description: said.body });
		}
		onSaved?.(answered);
	}

	const staged = draft ? stagedReads(draft) : [];
	const findings = run ? run.outcomes.filter(needsReading) : [];
	// one call for the whole screen: the slots draw the blocking messages and the press below them
	// is held by the same set, so a second call could disagree with the first
	const { blocking, advisory } = checkDraft(draft?.staged ?? {});

	return (
		<section className={cn("flex flex-col gap-6", className)}>
			{findings.length > 0 ? (
				<section
					aria-label="Import results"
					className="flex flex-col gap-4 outline-none"
					ref={results}
					tabIndex={-1}
				>
					<ImportOutcomes
						agentName={agentName}
						onAddPlan={onAddPlan}
						onOpenTeam={onOpenTeam}
						outcomes={findings}
					/>
				</section>
			) : null}

			{loading ? null : (
				<div className="flex flex-col gap-4">
					<p className="text-note text-muted-foreground">{SLOTS_TAIL}</p>
					<ItemGroup className="gap-3">
						{REPORTS_IN_ORDER.map((report) => (
							<Slot
								blocking={blocking[report]}
								key={report}
								lastUploaded={context.lastUploaded[report]}
								onMove={(wrong) => stageInto(wrong.read, wrong, report)}
								onRemove={() => remove(report)}
								onTake={(file) => void choose(report, file)}
								report={report}
								saving={saving}
								staged={stagedIn(draft, report)}
								state={slots[report]}
							/>
						))}
					</ItemGroup>
				</div>
			)}

			{loading || !draft || staged.length === 0 ? null : (
				<Review
					advisory={advisory}
					blocking={blocking}
					context={context}
					draft={draft}
					kept={kept}
					onDiscard={() => {
						clear();
						setSlots({});
						setRun(null);
					}}
					onSave={() => void save()}
					overlay={overlay}
					run={run}
					saving={saving}
					setOverlay={setOverlay}
					step={step}
				/>
			)}
		</section>
	);
}

/** one report's slot: what it asks for, what it is holding, and the drop that fills it */
function Slot({
	report,
	state,
	staged,
	saving,
	blocking,
	lastUploaded,
	onTake,
	onRemove,
	onMove,
}: {
	report: ReportType;
	/** the manila day the newest stored file of this report was uploaded; absent when none was */
	lastUploaded?: string;
	state?: SlotState;
	/** what this report holds on the draft, once a read has landed in its own slot */
	staged?: StagedSlot;
	/** a run is in flight: the slots stay on screen through it, and every press on them is held */
	saving: boolean;
	/** why this slot's emptiness is refusing Save, where it is */
	blocking?: string;
	onTake: (file: File) => void;
	onRemove: () => void;
	onMove: (wrong: WrongSlot) => void;
}) {
	const messageId = useId();
	const { getInputProps, getRootProps, isDragActive, open } = useDropzone({
		accept: XLSX,
		multiple: false,
		// the frame takes no file while a run is in flight: that run was planned off the draft as it
		// stood, and a fourth read landing under it would be written by a Save that never saw it
		disabled: saving,
		// the press below is the only way in by click or key, so the frame never opens a second dialog
		noClick: true,
		noKeyboard: true,
		onDrop: (accepted, refused) => {
			// a file the accept filter turned away is read anyway: the reader's own refusal names it
			// and says what to export instead, where a drop that did nothing says nothing
			const taken = accepted[0] ?? refused[0]?.file;
			if (taken) onTake(taken);
		},
	});
	const stopped = state?.kind === "wrong-slot" || state?.kind === "failed";
	const filled = state === undefined && staged !== undefined;
	// a slot reading a workbook, or holding one it could not read, has its own line to draw and this
	// is not it — the refusal only has the floor while the slot is otherwise empty
	const refusing =
		state === undefined && staged === undefined ? blocking : undefined;
	return (
		<Item
			{...getRootProps()}
			className={cn(
				"min-h-20",
				// the frame is the whole of the dragged-over state; it introduces no words of its own.
				// the saving half is the hook's: it drops its drag handlers when disabled without
				// clearing its own drag-active flag, so a frame the pointer was over as a run began
				// would stay lit with no dragleave left to put it out.
				// no backticks in here — the conformance gate's paren scan reads one as a template
				// literal and swallows the rest of the file
				isDragActive && !saving
					? "border-2 border-foreground bg-(--surface-muted)"
					: stopped
						? "border-dashed border-destructive"
						: state || staged
							? "border-border"
							: "border-dashed border-input",
			)}
			variant="outline"
		>
			{/* the press below is the control; this is the file dialog it opens. out of flow, so the
			    row's gap does not open a gap around a node 0px wide */}
			<input {...getInputProps({ "aria-hidden": true })} className="absolute" />
			{/* the vendored media self-starts only beside a description, and this slot carries none:
			    without this the icon sits halfway down a filled slot instead of beside its name. the
			    title row below takes the tile's height, so the name's line centres on the tile */}
			<ItemMedia
				className="size-10 self-start rounded-md bg-secondary"
				variant="icon"
			>
				<FileSpreadsheetIcon className="size-5" />
			</ItemMedia>
			<ItemContent>
				{/* the name over the day, together as tall as the tile beside them */}
				<ItemTitle className="min-h-10 flex-col items-start justify-center gap-0">
					<span className="text-row-title">{REPORT_NAME[report]}</span>
					{lastUploaded ? (
						<span className="text-caption font-regular text-(--slate-600)">
							Last uploaded {longDayLabel(lastUploaded)}
						</span>
					) : null}
				</ItemTitle>
				<SlotBody
					blocking={refusing}
					messageId={messageId}
					onMove={onMove}
					onRemove={onRemove}
					report={report}
					saving={saving}
					staged={staged}
					state={state}
				/>
			</ItemContent>
			{filled ? null : (
				<ItemActions className="w-full justify-end sm:w-auto">
					{state?.kind === "reading" ? (
						<p className="flex items-center gap-2 text-ui">
							{/* the spinner ships its own role=status and label; the line beside it is the one that speaks */}
							<Spinner aria-hidden="true" />
							Reading…
						</p>
					) : (
						<>
							<span className="hidden text-note text-muted-foreground sm:inline">
								Drop it here, or
							</span>
							{/* the label carries the report: three bare presses in a list are unusable */}
							<Button
								aria-describedby={refusing ? messageId : undefined}
								aria-disabled={saving}
								aria-label={`Choose file for ${REPORT_NAME[report]}`}
								className={cn(
									phonePress,
									heldRowPress,
									"border-input px-3.5 sm:h-9",
								)}
								// the guard is load-bearing twice over: the hook hands back a null open while
								// it is disabled, and the type says it never does
								onClick={() => {
									if (!saving) open();
								}}
								type="button"
								variant="outline"
							>
								Choose file
							</Button>
						</>
					)}
				</ItemActions>
			)}
		</Item>
	);
}

/**
 * the slot's own line, under its name. a read in the wrong place, a file that would not read, the
 * file this slot is holding, or — on an empty slot — why Save will not go without one
 */
function SlotBody({
	report,
	state,
	staged,
	saving,
	blocking,
	messageId,
	onRemove,
	onMove,
}: {
	report: ReportType;
	state?: SlotState;
	staged?: StagedSlot;
	saving: boolean;
	/** already filtered to the empty slot by the caller; the *Choose file* press points at it */
	blocking?: string;
	messageId: string;
	onRemove: () => void;
	onMove: (wrong: WrongSlot) => void;
}) {
	// the slot's own frame is the only box a stopped slot draws. the wrapper inside it carries the
	// role=alert — a file landing in the wrong slot is an announcement, heading and body together
	if (state?.kind === "wrong-slot")
		return (
			<div
				className="flex flex-col items-start gap-2.5 pt-1.5 text-destructive"
				role="alert"
			>
				<Refusal
					body={wrongSlotMessage(state.name, state.read.report, report)}
					title="Wrong report for this slot"
				/>
				{/* in flow under the message rather than up in the slot's actions: a second press
				    beside Choose file is the confusion the message is trying to clear */}
				<Button
					aria-disabled={saving}
					className={heldRowPress}
					onClick={() => {
						if (!saving) onMove(state);
					}}
					size="sm"
					type="button"
					variant="outline"
				>
					{moveToSlotLabel(state.read.report)}
				</Button>
			</div>
		);

	if (state?.kind === "failed") {
		const message = failureMessage(state.name, state.failure);
		return (
			<div className="pt-1.5 text-destructive" role="alert">
				<Refusal body={message.body} title={message.title} />
			</div>
		);
	}

	if (!staged)
		return blocking ? (
			<div className="pt-1.5">
				<FieldMessage id={messageId}>{blocking}</FieldMessage>
			</div>
		) : null;
	const { file, read } = staged;
	return (
		// what a filled slot is: which workbook, how big, what it covers, how many rows. unclamped —
		// at 375 the four run past two lines, and the last of them is the row count
		<p className="flex flex-wrap items-center gap-2 pt-1.5 text-caption">
			<CheckIcon aria-hidden="true" className="size-4 shrink-0" />
			{file ? (
				<>
					<span className="font-mono">{file.name}</span>
					<span className="text-muted-foreground">
						{fileSizeLabel(file.size)}
					</span>
				</>
			) : null}
			<span className="text-muted-foreground">
				{coverageLabel(read.header.coverage)}
			</span>
			<span className="font-semibold">{rowCount(read.rows.length)}</span>
			{/* the label carries the report: three bare crosses in a list are unusable */}
			<Button
				aria-disabled={saving}
				aria-label={`Take the ${REPORT_NAME[report]} file back off`}
				className={heldRowPress}
				onClick={() => {
					if (!saving) onRemove();
				}}
				size="icon-sm"
				type="button"
				variant="ghost"
			>
				<XIcon />
			</Button>
		</p>
	);
}

/**
 * what a stopped slot says, shaped like the filled slot's line above it. the caller carries the
 * ink and the announcement: only one of the two refusals has a press under it
 */
function Refusal({ title, body }: { title: string; body: string }) {
	return (
		<p className="flex items-start gap-2">
			<TriangleAlertIcon
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0"
			/>
			<span className="flex flex-col gap-0.5">
				<span className="text-note font-semibold">{title}</span>
				<span className="text-note">{body}</span>
			</span>
		</p>
	);
}

/** the staged files a list's rows were read off, in the order the slots keep */
function fileNames(draft: Draft, from: ReportType[]): string[] {
	return REPORTS_IN_ORDER.filter((report) => from.includes(report))
		.map((report) => draft.files[report]?.name)
		.filter((name) => name !== undefined);
}

/** the draft under the slots: what Save will add, what is worth a look, and the press that writes */
function Review({
	draft,
	context,
	kept,
	saving,
	step,
	run,
	blocking,
	advisory,
	overlay,
	setOverlay,
	onSave,
	onDiscard,
}: {
	draft: Draft;
	context: ImportContext;
	kept: boolean;
	saving: boolean;
	step: ReportType | "choices" | null;
	run: SaveRun | null;
	/** the empty slots refusing Save; each already draws its own message above this section */
	blocking: BlockingIssues;
	advisory: CoverageSpread;
	overlay: Overlay | null;
	setOverlay: (overlay: Overlay | null) => void;
	onSave: () => void;
	onDiscard: () => void;
}) {
	const refusalId = useId();
	const staged = stagedReads(draft);
	const nap = staged.find(isNap);
	const issued = staged.find(isPoliciesIssued);
	const agents = newAgents(draft, context);
	const products = newProducts(draft, context);
	const disagreements = nap && issued ? dateDisagreements(nap, issued) : [];
	const unreported = nap && issued ? unreportedByNap(nap, issued) : [];
	const needed = REPORTS_IN_ORDER.filter(
		(report) => blocking[report] !== undefined,
	);
	// a blocking issue is about the press she is about to make and a refusal about one already made,
	// and the edit that raised the issue came after the run — so the issue is the newer of the two
	const refusal = needed.length > 0 ? saveNeedsFiles(needed) : saveRefusal(run);

	return (
		<div className="flex flex-col gap-6">
			<p className="text-note text-muted-foreground">
				{keptSinceLabel(draft.stagedAt)}
			</p>

			{agents.length > 0 || products.length > 0 ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-display text-h4">What Save will add</h2>
					<ItemGroup className="gap-2">
						{agents.length > 0 ? (
							<Strip
								count={agents.length}
								disabled={saving}
								heading={agentsAddedHeading(agents.length)}
								onOpen={() => setOverlay("agents")}
								tone="add"
							/>
						) : null}
						{products.length > 0 ? (
							<Strip
								count={products.length}
								disabled={saving}
								heading={productsAddedHeading(products.length)}
								onOpen={() => setOverlay("products")}
								tone="add"
							/>
						) : null}
					</ItemGroup>
				</section>
			) : null}

			{disagreements.length > 0 || unreported.length > 0 || advisory.differ ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-display text-h4">Worth a look</h2>
					<ItemGroup className="gap-2">
						{disagreements.length > 0 ? (
							<Strip
								count={disagreements.length}
								disabled={saving}
								heading={datesDifferHeading(disagreements.length)}
								onOpen={() => setOverlay("dates")}
								tone="look"
							/>
						) : null}
						{unreported.length > 0 ? (
							<Strip
								count={unreported.length}
								disabled={saving}
								heading={unreportedHeading(unreported.length)}
								onOpen={() => setOverlay("unreported")}
								tone="look"
							/>
						) : null}
						{advisory.differ ? (
							<Note
								body={coverageOverlapNote(advisory.overlap)}
								heading={COVERAGE_DIFFERS_HEADING}
							/>
						) : null}
					</ItemGroup>
				</section>
			) : null}

			{kept ? null : (
				<p className="text-note text-muted-foreground">{NOT_KEPT}</p>
			)}

			<div className="flex flex-col gap-1.5">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
					{/* held with aria-disabled rather than disabled, which would drop focus off the press
					    she is standing on and announce the label change to nobody */}
					<Button
						aria-busy={saving}
						aria-describedby={refusal ? refusalId : undefined}
						aria-disabled={saving || needed.length > 0}
						className={cn(phonePress, heldRowPress, "px-4.5 sm:h-10")}
						onClick={() => {
							if (needed.length === 0) onSave();
						}}
						type="button"
					>
						{saving ? <Spinner aria-hidden="true" /> : <UploadIcon />}
						{saving ? "Saving…" : "Save"}
					</Button>
					{/* mounted empty and written into, so each step is announced as it starts */}
					<p className="text-note text-muted-foreground" role="status">
						{step ? savingStepLabel(step) : ""}
					</p>
					{/* bare text at the far end: weight and distance both work against a mis-press */}
					<Button
						aria-disabled={saving}
						className={cn(
							phonePress,
							heldRowPress,
							dangerGhost,
							"px-3 sm:ml-auto sm:h-10",
						)}
						onClick={() => {
							if (!saving) setOverlay("discard");
						}}
						type="button"
						variant="destructive"
					>
						<Trash2Icon />
						Discard draft
					</Button>
				</div>
				{/* neither reading has a field to focus: a run's refusal names no control at all, and the
				    blocking one's slot is already carrying the whole of it */}
				{refusal ? <FieldMessage id={refusalId}>{refusal}</FieldMessage> : null}
			</div>

			{agents.length > 0 ? (
				<NewAgentsDialog
					agents={agents}
					onOpenChange={(open) => setOverlay(open ? "agents" : null)}
					open={overlay === "agents"}
					sources={fileNames(
						draft,
						agents.map((agent) => agent.from),
					)}
				/>
			) : null}
			{products.length > 0 ? (
				<NewProductsDialog
					onOpenChange={(open) => setOverlay(open ? "products" : null)}
					open={overlay === "products"}
					products={products}
					sources={fileNames(draft, ["NAP"])}
				/>
			) : null}
			{disagreements.length > 0 ? (
				<ListDialog
					onOpenChange={(open) => setOverlay(open ? "dates" : null)}
					open={overlay === "dates"}
				>
					<DateDisagreements rows={disagreements} />
				</ListDialog>
			) : null}
			{unreported.length > 0 ? (
				<ListDialog
					onOpenChange={(open) => setOverlay(open ? "unreported" : null)}
					open={overlay === "unreported"}
				>
					<UnreportedPolicies rows={unreported} />
				</ListDialog>
			) : null}
			<DiscardDialog
				onConfirm={onDiscard}
				onOpenChange={(open) => setOverlay(open ? "discard" : null)}
				open={overlay === "discard"}
				reports={staged.map((read) => read.report)}
			/>
		</div>
	);
}

/**
 * what the press has to say for itself after a run. a complete run says nothing — the screen it
 * leaves behind is the report, and the outcomes above it carry the detail
 */
function saveRefusal(run: SaveRun | null): string | undefined {
	if (!run || run.complete) return undefined;
	return run.outcomes.length === 0 ? SAVE_DID_NOT_START : SAVE_AGAIN;
}

/** one finding, stated. the whole row is the press that opens its list — there is none inside it */
function Strip({
	heading,
	count,
	tone,
	disabled,
	onOpen,
}: {
	heading: string;
	count: number;
	/** `look` is a finding Save will not act on, and its count reads back rather than forward */
	tone: "add" | "look";
	disabled: boolean;
	onOpen: () => void;
}) {
	return (
		<Item asChild variant="outline">
			<button
				aria-disabled={disabled}
				aria-haspopup="dialog"
				className={cn(
					heldRowPress,
					"min-h-16 text-left hover:border-input hover:bg-(--surface-muted)",
				)}
				onClick={() => {
					if (!disabled) onOpen();
				}}
				type="button"
			>
				{/* the heading is the row and it wraps: the vendored title clamps to one line, which at
				    375 would drop the end of the longest of them */}
				<ItemContent>
					<span className="text-row-title">{heading}</span>
				</ItemContent>
				{/* the count and the chevron restate the heading, so the row's name is the heading alone */}
				<ItemActions aria-hidden="true">
					{tone === "add" ? (
						<PlusIcon className="size-3.5 text-(--slate-600)" />
					) : (
						<EyeIcon className="size-3.5 text-(--text-placeholder)" />
					)}
					<span
						className={cn(
							"text-row-title",
							tone === "look" && "text-muted-foreground",
						)}
					>
						{count}
					</span>
					<ChevronRightIcon className="size-4 text-(--text-placeholder)" />
				</ItemActions>
			</button>
		</Item>
	);
}

/**
 * a finding with no list behind it, which is what keeps it out of `Strip`: that row is a press and
 * says so, and a press opening nothing is the promise this component exists not to make
 */
function Note({ heading, body }: { heading: string; body?: string }) {
	return (
		<Item className="min-h-16" variant="outline">
			{/* the mark the look strips carry, here at the heading's first line rather than the middle
			    of the block: both of these headings wrap at 375 */}
			<ItemMedia className="self-start" variant="icon">
				<EyeIcon className="size-3.5 text-(--text-placeholder)" />
			</ItemMedia>
			<ItemContent>
				{/* unclamped, as the strips' headings are: the vendored title would drop the end of these */}
				<span className="text-row-title">{heading}</span>
				{body ? (
					<ItemDescription className="line-clamp-none">
						<span className="text-note">{body}</span>
					</ItemDescription>
				) : null}
			</ItemContent>
		</Item>
	);
}

/**
 * the second press on a draft she cannot get back. it itemises what the press will cost — the
 * reports she staged — rather than asking in the abstract, and opens on Cancel
 */
function DiscardDialog({
	open,
	onOpenChange,
	reports,
	onConfirm,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	reports: ReportType[];
	onConfirm: () => void;
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="gap-4.5 sm:max-w-(--dialog-w)">
				{/* the vendored content's own close sits top right; the heading keeps clear of it */}
				<DialogHeader className="pr-8">
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Discard this draft?</span>
					</DialogTitle>
					<DialogDescription>
						<span className="text-subtle">
							Nothing has been written yet. The staged files are all this takes
							back off, and you would start again from the three slots.
						</span>
					</DialogDescription>
				</DialogHeader>
				<dl className="grid grid-cols-[minmax(0,max-content)_1fr] gap-x-4 gap-y-1.5 text-ui">
					{reports.map((report) => (
						<div
							className="col-span-full grid grid-cols-subgrid items-baseline"
							key={report}
						>
							<dt className="font-medium">{REPORT_NAME[report]}</dt>
							<dd className="text-note text-muted-foreground">Taken off</dd>
						</div>
					))}
				</dl>
				<DialogFooter className="flex-row justify-end pt-1">
					<DialogClose asChild>
						<Button
							className="h-10 border-input px-4.5"
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
					</DialogClose>
					<DialogClose asChild>
						<Button
							className={cn("h-10 px-4.5", dangerSolid)}
							onClick={onConfirm}
							type="button"
							variant="destructive"
						>
							Discard draft
						</Button>
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/**
 * both files are in the browser together, so the pair is checked before either is sent. the issue
 * dates below are read from Policies Issued and go no further than this table
 * (spec/import.md §Cross-check on NAP).
 */
function DateDisagreements({ rows }: { rows: DateDisagreement[] }) {
	return (
		<>
			<CrossCheckHeader
				body="NAP and Policies Issued give these policies different issue dates. One of the two was exported over a different window, or from an older pull. Check both in PRISM before importing."
				title={`The two files disagree about ${policyCount(rows.length)}`}
			/>
			<ListScroll>
				<Table aria-label="Policies the two files date differently">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={listHeadCell}>Policy number</TableHead>
							<TableHead className={listHeadCell}>Policies Issued</TableHead>
							<TableHead className={listHeadCell}>NAP</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row) => (
							<TableRow key={row.policyNumber}>
								<TableCell className={listCodeCell}>
									{row.policyNumber}
								</TableCell>
								<TableCell className={listCell}>
									{longDayLabel(row.firstIssueDate)}
								</TableCell>
								<TableCell className={listCell}>
									{longDayLabel(row.transactionDate)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</ListScroll>
			<ListFooter />
		</>
	);
}

/**
 * the second half of the same pair check, and its own finding: nap carries no transaction for the
 * policy at all. the first issue dates below are read from Policies Issued and go no further than
 * this table either (spec/import.md §Cross-check on NAP).
 */
function UnreportedPolicies({ rows }: { rows: UnreportedPolicy[] }) {
	return (
		<>
			<CrossCheckHeader
				body="Importing will not count them: production comes from NAP alone. Next week's NAP should carry them. If the same policies come back week after week, NAP is genuinely behind, and that is one for Pru."
				title={`Policies Issued lists ${policyCount(rows.length)} the NAP file has not reported yet`}
			/>
			<ListScroll>
				<Table aria-label="Policies the NAP file has not reported yet">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={listHeadCell}>Policy number</TableHead>
							<TableHead className={listHeadCell}>First issue date</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row) => (
							<TableRow key={row.policyNumber}>
								<TableCell className={listCodeCell}>
									{row.policyNumber}
								</TableCell>
								<TableCell className={listCell}>
									{longDayLabel(row.firstIssueDate)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</ListScroll>
			<ListFooter />
		</>
	);
}

/** the heading both cross-check tables carry, which is also the dialog's own name for itself */
function CrossCheckHeader({ title, body }: { title: string; body: string }) {
	return (
		<DialogHeader className={cn(listHeader, "flex-row items-start gap-2.5")}>
			<TriangleAlertIcon
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0"
			/>
			<div className="flex flex-col gap-0.5">
				<DialogTitle>
					<span className="text-brand-lg">{title}</span>
				</DialogTitle>
				<DialogDescription>
					<span className="text-note">{body}</span>
				</DialogDescription>
			</div>
		</DialogHeader>
	);
}

type FileFailure = Extract<FileState, { ok: false }>;

/**
 * the wrong file and a damaged file read differently: one means she grabbed the wrong export, the
 * other that the right export will not parse, and only the second names a column and a sheet row.
 * `identify` cannot return the last two arms — it runs each reader against the report it already
 * matched — but they are part of `ReadFailure`, so the switch stays total.
 */
function failureMessage(
	name: string,
	failure: FileFailure,
): { title: string; body: string } {
	switch (failure.reason) {
		case "unknown-report":
			return {
				title: `${name} is not one of the three reports`,
				body: "Its columns match no NAP, Agent List or Policies Issued export. Check which report you exported from PRISM. Nothing was imported.",
			};
		case "unopenable":
			return {
				title: `${name} could not be opened`,
				body: "This is not an .xlsx workbook, or the download did not finish. Export it again from PRISM. Nothing was imported.",
			};
		case "unreadable-cell":
			return {
				title: `${name} could not be read`,
				body: `The ${failure.column} column on sheet row ${failure.sheetRow} holds something this report cannot use. Nothing was imported.`,
			};
		case "no-coverage-window":
			return {
				title: `${name} could not be read`,
				body: "Its header block carries no date range, so nothing says what the file covers. Export it again from PRISM. Nothing was imported.",
			};
		case "no-header-block":
			return {
				title: `${name} could not be read`,
				body: `Its header block has no ${failure.label} line. Export it again from PRISM. Nothing was imported.`,
			};
		case "no-column-headers":
		case "wrong-report":
			return {
				title: `${name} could not be read`,
				body: "Its column headings are not where this report writes them. Export it again from PRISM. Nothing was imported.",
			};
	}
}
