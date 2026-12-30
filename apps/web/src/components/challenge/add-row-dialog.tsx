import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, useId, useRef, useState } from "react";
import {
	type Resolver,
	type UseFormRegisterReturn,
	useForm,
	useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import type {
	CatalogueActivity,
	CatalogueCategory,
	Occupation,
} from "@/activity/catalogue.server";
import {
	createActivityInput,
	type RecordedByInput,
} from "@/activity/catalogue-inputs";
import type { NameHolder } from "@/activity/compose-writes";
import { isClientStep } from "@/activity/funnels";
import type {
	AddChallengeRowResult,
	AddOnTheSpotRow,
	AddOnTheSpotRowResult,
	ChallengeGroupDetail,
	RowBase,
	RowDials,
	SetChallengeRowGroupResult,
} from "@/challenge/compose-challenge.server";
import type { RowClient } from "@/challenge/row-clients.server";
import type { RowRule } from "@/challenge/score-challenge.server";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { SaveButton } from "@/components/form/save";
import { segmentOption } from "@/components/form/segment-option";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Field,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	ToggleGroup as SegmentGroup,
	ToggleGroupItem,
} from "@/components/ui/toggle-group";
import { RECORDED_BY_LABEL } from "@/components/um/catalogue-dialogs";
import type { ChallengeStep } from "@/db/schema";
import { SALES_STEPS } from "@/home/sales-funnel";
import { cn } from "@/lib/utils";
import {
	challengeRefusal,
	refusalLine,
	SAVE_FAILED,
} from "./challenge-refusals";
import {
	ClientHistoryFields,
	clientToSend,
	OccupationField,
	useClientConditions,
} from "./client-conditions";
import { PointsSentence } from "./points-sentence";
import { RowConditions } from "./row-conditions";
import {
	CHALLENGE_STEP_LABEL,
	clientChips,
	type Dials,
	type DialsText,
	dialsForm,
	firstDaysChip,
	minApiText,
	openingPoints,
	posterLine,
	ruleChips,
} from "./rows";

export interface AddRowDialogProps {
	/** the unit's categories and their activities, each carrying its default price */
	catalogue: CatalogueCategory[];
	/** the challenge's own groups, in order; none leaves the dialog without a group box */
	groups: ChallengeGroupDetail[];
	/** the challenge's window from coded, which every row carries and none can leave */
	firstDaysFromCoded: number | null;
	/** the unit's occupation list, which a client-step row can narrow its clients to */
	occupations: Occupation[];
	/** the row, priced; the dialog closes itself once it lands */
	onAdd: (
		row: RowDials & {
			base: RowBase;
			rule: RowRule;
			client: RowClient | null;
		},
	) => Promise<AddChallengeRowResult>;
	/** the row on an activity made here, which joins the unit's catalogue */
	onAddOnTheSpot: (
		row: RowDials & {
			activity: AddOnTheSpotRow["activity"];
			rule: Omit<RowRule, "minApi">;
		},
	) => Promise<AddOnTheSpotRowResult>;
	/** a new row lands in no group; a group picked here is a second write once it has */
	onMoveRow: (
		rowId: string,
		groupId: string | null,
	) => Promise<SetChallengeRowGroupResult>;
	onOpenChange: (open: boolean) => void;
}

/** a base as the list holds it: `step:approached`, `activity:<id>`, or a new activity made here */
type BaseKey = string;

const stepKey = (step: ChallengeStep): BaseKey => `step:${step}`;
const ISSUED = stepKey("issued");
const CAREER_PREVIEW = stepKey("career-preview");
const activityKey = (id: string): BaseKey => `activity:${id}`;
/** whether a base is a step a client moves through, the one kind of row that picks its clients */
const onClientStep = (key: BaseKey) =>
	key.startsWith("step:") && isClientStep(key.slice(5) as ChallengeStep);
const NEW_ACTIVITY: BaseKey = "new";

/** the group box's value for a row in none; a group id is a uuid, so it cannot collide */
export const NO_GROUP = "none";

/** the boxes as the dom holds them: the dials, the api floor, and the new activity that only its mode reads */
interface AddRowText extends DialsText {
	/** in pesos, on an issued row only; emptied as any other base is picked */
	minApi: string;
	name: string;
	categoryId: string;
	recordedBy: RecordedByInput | "";
}

type AddRowValues = Dials & { minApi: number | null } & Partial<
		AddOnTheSpotRow["activity"]
	>;

const BLANK: AddRowText = {
	pointsEach: "",
	forEveryN: "",
	dailyCap: "",
	totalCap: "",
	minApi: "",
	name: "",
	categoryId: "",
	recordedBy: "",
};

const addForm = dialsForm.extend({ minApi: minApiText });

/** a new activity checked by the catalogue's own rules, beside the row's dials */
const onTheSpotForm = addForm.extend({
	name: createActivityInput.shape.name,
	categoryId: z.string().min(1, "Pick a category"),
	recordedBy: createActivityInput.shape.recordedBy,
});

const addResolver = zodResolver(addForm) as unknown as Resolver<
	AddRowText,
	unknown,
	AddRowValues
>;
const onTheSpotResolver = zodResolver(onTheSpotForm) as unknown as Resolver<
	AddRowText,
	unknown,
	AddRowValues
>;

const NO_BASE = "Pick what the row pays for.";

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const baseOption = cn(
	"flex min-h-11 w-full items-center rounded-md px-2.5 text-left text-ui outline-none pointer-fine:min-h-9",
	"hover:bg-muted focus-visible:shadow-(--ring-focus-inset) aria-checked:bg-primary aria-checked:font-semibold aria-checked:text-primary-foreground",
);
const groupHead = cn("px-2.5 pt-3 pb-1.5 text-caption text-muted-foreground");
const chip = cn("rounded-pill bg-muted px-2 text-note");
// the list foot: a way out of the list rather than one of its entries, so it is drawn outlined
const newOption = cn(baseOption, "mt-3 gap-2 bg-card shadow-(--ring-default)");
const box = cn("h-10 w-full px-3", invalidControl);

/** what a base is read from, where the name alone would leave the um guessing */
const BASE_NOTE: Record<string, string> = {
	[ISSUED]: "Issued is read from the PRISM import; agents don’t log it.",
	[CAREER_PREVIEW]:
		"Counts each recruit who signed up from the member’s own link or QR, on the day they signed up. Invite taps don’t count.",
};

/**
 * one row added to a challenge: what it pays for — a funnel step, an activity, or one made here —
 * then its points and caps, and its group. open while mounted, so each opening starts from nothing
 * picked
 */
export function AddRowDialog({
	catalogue,
	groups,
	firstDaysFromCoded,
	occupations,
	onAdd,
	onAddOnTheSpot,
	onMoveRow,
	onOpenChange,
}: AddRowDialogProps) {
	const ids = useId();
	const [baseKey, setBaseKey] = useState<BaseKey>("");
	const [variantIds, setVariantIds] = useState<string[]>([]);
	const [countDays, setCountDays] = useState(false);
	const [detailsRefusal, setDetailsRefusal] = useState<string | null>(null);
	const clients = useClientConditions(null);
	const [groupId, setGroupId] = useState(NO_GROUP);
	const [missingBase, setMissingBase] = useState(false);
	// the name a new activity collided with, offered back as the pick it should have been
	const [heldName, setHeldName] = useState<NameHolder | null>(null);
	// the row landed but its group did not: nothing is left to add, only why it sits in none
	const [unplaced, setUnplaced] = useState<string | null>(null);
	const firstBase = useRef<HTMLButtonElement>(null);
	// a price the um typed survives a pick that has no price of its own to offer
	const typedPoints = useRef(false);
	// the resolver runs outside render, so it reads the mode the last pick set
	const makingActivity = useRef(false);

	const {
		register,
		handleSubmit,
		setValue,
		setError,
		clearErrors,
		trigger,
		control,
		formState,
	} = useForm<AddRowText, unknown, AddRowValues>({
		resolver: (values, context, options) =>
			(makingActivity.current ? onTheSpotResolver : addResolver)(
				values,
				context,
				options,
			),
		defaultValues: BLANK,
	});
	const { errors, isSubmitting, isSubmitted } = formState;
	const typed = useWatch({ control });

	const activities = catalogue.flatMap((category) =>
		category.activities.map((activity) => ({ activity, category })),
	);
	const picked = activities.find(
		({ activity }) => activityKey(activity.id) === baseKey,
	);

	/** the variants in the order their price is taken: the one just pressed first */
	const price = (
		activity: CatalogueActivity | null,
		variantIds: readonly string[],
	) => {
		const opening =
			activity === null ? null : openingPoints(activity, variantIds);
		if (opening === null && typedPoints.current) return;
		typedPoints.current = false;
		setValue("pointsEach", opening === null ? "" : String(opening), {
			shouldValidate: isSubmitted,
		});
	};

	const pickBase = (next: BaseKey) => {
		// radix clears a single group when its checked item is pressed again; a base stays picked
		if (next === "" || next === baseKey) return;
		makingActivity.current = next === NEW_ACTIVITY;
		setBaseKey(next);
		setVariantIds([]);
		setDetailsRefusal(null);
		// the conditions carry across the three client steps, and no other base draws them
		if (!onClientStep(next)) clients.clear();
		setMissingBase(false);
		setHeldName(null);
		// only an issued row carries a floor, so another base never submits one it hid
		if (next !== ISSUED) setValue("minApi", "");
		if (isSubmitted)
			clearErrors(["name", "categoryId", "recordedBy", "minApi"]);
		const activity =
			activities.find(({ activity }) => activityKey(activity.id) === next)
				?.activity ?? null;
		price(activity, []);
	};

	const pickVariants = (next: string[], pressed: string | null) => {
		setVariantIds(next);
		setDetailsRefusal(null);
		if (picked)
			price(picked.activity, pressed === null ? next : [pressed, ...next]);
	};

	/** the second write behind the one press: the landed row under the group picked for it */
	const place = async (rowId: string) => {
		const landed = () => {
			toast.success("Row added.");
			onOpenChange(false);
		};
		if (groupId === NO_GROUP) {
			landed();
			return;
		}
		const group = groups.find((one) => one.id === groupId)?.name;
		let why: string | null;
		try {
			why = refusalLine(await onMoveRow(rowId, groupId));
		} catch {
			why = SAVE_FAILED;
		}
		// a refused move leaves the row in no group: the dialog stays open to say why, and toasts nothing
		if (why === null) landed();
		else
			setUnplaced(
				`The row is added, in no group. It didn’t go under ${group}: ${why}`,
			);
	};

	const addOnTheSpot = async ({
		name,
		categoryId,
		recordedBy,
		pointsEach,
		forEveryN,
		dailyCap,
		totalCap,
	}: AddRowValues) => {
		// the on-the-spot resolver has checked all three
		if (!name || !categoryId || !recordedBy) return;
		try {
			const result = await onAddOnTheSpot({
				pointsEach,
				forEveryN,
				dailyCap,
				totalCap,
				activity: { name, categoryId, recordedBy },
				rule: { countDays },
			});
			if (result.ok) {
				await place(result.rowId);
				return;
			}
			if (result.reason === "duplicate_name") {
				const category = catalogue.find((one) => one.id === categoryId);
				setHeldName(result.held);
				setError(
					"name",
					{
						message: `${category?.name ?? "That category"} already has “${result.held.name}”.`,
					},
					{ shouldFocus: true },
				);
				return;
			}
			if (result.reason === "unknown_category") {
				setError("categoryId", {
					message: "That category is gone. Pick another.",
				});
				return;
			}
			setError("root", { message: challengeRefusal(result) });
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	};

	const save = handleSubmit(async (values) => {
		if (baseKey === NEW_ACTIVITY) {
			await addOnTheSpot(values);
			return;
		}
		const { pointsEach, forEveryN, dailyCap, totalCap, minApi } = values;
		const dials = { pointsEach, forEveryN, dailyCap, totalCap };
		const base: RowBase | null = picked
			? { activityTypeId: picked.activity.id, variantIds }
			: baseKey.startsWith("step:")
				? { funnelStep: baseKey.slice(5) as ChallengeStep }
				: null;
		if (base === null) return;
		try {
			const result = await onAdd({
				base,
				...dials,
				rule: { countDays, minApi },
				client: onClientStep(baseKey) ? clientToSend(clients.client) : null,
			});
			if (result.ok) {
				await place(result.id);
				return;
			}
			if (result.reason === "variant_not_on_activity") {
				setDetailsRefusal(challengeRefusal(result));
				return;
			}
			if (result.reason === "min_api_not_on_issued" && baseKey === ISSUED) {
				setError(
					"minApi",
					{ message: challengeRefusal(result) },
					{ shouldFocus: true },
				);
				return;
			}
			if (clients.refused(result)) return;
			setError("root", { message: challengeRefusal(result) });
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	const submit = (event: FormEvent<HTMLFormElement>) => {
		if (isSubmitting || unplaced !== null) {
			event.preventDefault();
			return;
		}
		if (baseKey === "") {
			event.preventDefault();
			setMissingBase(true);
			void trigger();
			firstBase.current?.focus();
			return;
		}
		if (onClientStep(baseKey) && !clients.passes()) {
			event.preventDefault();
			// the pills sit above the dials, so they take focus and the dials only mark
			void trigger();
			return;
		}
		void save(event);
	};

	// in the order a failed submit should focus them: the new activity heads the form
	const nameRegistration = register("name");
	const categoryRegistration = register("categoryId");
	const pointsRegistration = register("pointsEach");
	const minApiRegistration = register("minApi");
	const makingNew = baseKey === NEW_ACTIVITY;
	const pickingClients = onClientStep(baseKey);
	const baseName = picked
		? picked.activity.name
		: makingNew
			? typed.name?.trim() || "New activity"
			: baseKey === ""
				? null
				: CHALLENGE_STEP_LABEL[baseKey.slice(5) as ChallengeStep];
	const heldPick =
		heldName === null
			? undefined
			: activities.find(({ activity }) => activity.id === heldName.id);
	const typedFloor = minApiText.safeParse(typed.minApi ?? "");
	const typedEvery = Number((typed.forEveryN ?? "").trim());
	const previewChips = [
		...(picked?.activity.axes
			.flatMap((axis) => axis.variants)
			.filter((variant) => variantIds.includes(variant.id))
			.map((variant) => variant.name) ?? []),
		...clientChips(pickingClients ? clients.client : null, occupations),
		...ruleChips(
			{
				countDays,
				minApi: typedFloor.success ? typedFloor.data : null,
			},
			Number.isInteger(typedEvery) && typedEvery > 0 ? typedEvery : null,
		),
		...(firstDaysFromCoded === null ? [] : [firstDaysChip(firstDaysFromCoded)]),
	];
	const poster =
		baseName === null
			? null
			: posterLine({
					name: baseName,
					pointsEach: typed.pointsEach ?? "",
					forEveryN: typed.forEveryN ?? "",
					dailyCap: typed.dailyCap ?? "",
					totalCap: typed.totalCap ?? "",
				});
	const baseHeadId = `${ids}-base`;
	const missingId = `${ids}-missing`;
	const rootId = `${ids}-root`;

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="flex max-h-(--dialog-max-h) flex-col gap-0 p-0 sm:max-w-(--dialog-w-wide)">
				<DialogHeader className="flex-none px-6 pt-6 pr-12 pb-4.5 shadow-(--divider-bottom)">
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Add activity</span>
					</DialogTitle>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col"
					noValidate
					onChange={() => {
						if (errors.root) clearErrors("root");
					}}
					onSubmit={submit}
				>
					{/* one scroller on a phone, the list above the dials; two side by side from 768 up */}
					<div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[var(--menu-w)_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
						<div className="flex flex-col bg-(--surface-muted) px-3 pt-1 pb-4 max-md:shadow-(--divider-bottom) md:min-h-0 md:overflow-y-auto md:shadow-[inset_-1px_0_0_0_var(--border-default)]">
							<span className="sr-only" id={baseHeadId}>
								What the row pays for
							</span>
							<div className="empty:hidden" role="alert">
								{missingBase ? (
									<div className="px-2.5 pt-3">
										<FieldMessage id={missingId}>{NO_BASE}</FieldMessage>
									</div>
								) : null}
							</div>
							<ToggleGroup.Root
								aria-describedby={missingBase ? missingId : undefined}
								aria-labelledby={baseHeadId}
								className="flex flex-col"
								onValueChange={pickBase}
								orientation="vertical"
								type="single"
								value={baseKey}
							>
								<span aria-hidden="true" className={groupHead}>
									Sales funnel
								</span>
								{SALES_STEPS.map((step, at) => (
									<ToggleGroup.Item
										className={baseOption}
										key={step}
										ref={at === 0 ? firstBase : undefined}
										value={stepKey(step)}
									>
										{CHALLENGE_STEP_LABEL[step]}
									</ToggleGroup.Item>
								))}
								<span aria-hidden="true" className={groupHead}>
									Recruitment funnel
								</span>
								<ToggleGroup.Item className={baseOption} value={CAREER_PREVIEW}>
									{CHALLENGE_STEP_LABEL["career-preview"]}
								</ToggleGroup.Item>
								{catalogue.map((category) =>
									category.activities.length === 0 ? null : (
										<div className="contents" key={category.id}>
											<span aria-hidden="true" className={groupHead}>
												{category.name}
											</span>
											{category.activities.map((activity) => (
												<ToggleGroup.Item
													className={baseOption}
													key={activity.id}
													value={activityKey(activity.id)}
												>
													{activity.name}
												</ToggleGroup.Item>
											))}
										</div>
									),
								)}
								{/* an activity lands in one of the unit's categories, so none leaves nowhere to make one */}
								{catalogue.length === 0 ? null : (
									<ToggleGroup.Item className={newOption} value={NEW_ACTIVITY}>
										<PlusIcon aria-hidden="true" className="size-4" />
										New activity
									</ToggleGroup.Item>
								)}
							</ToggleGroup.Root>
						</div>

						<div className="flex flex-col gap-7 p-6 md:min-h-0 md:overflow-y-auto">
							{makingNew ? (
								<NewActivityFields
									catalogue={catalogue}
									categoryField={categoryRegistration}
									categoryId={typed.categoryId ?? ""}
									errors={{
										name: errors.name?.message,
										categoryId: errors.categoryId?.message,
										recordedBy: errors.recordedBy?.message,
									}}
									heldPick={
										heldPick
											? {
													name: heldPick.activity.name,
													onPick: () =>
														pickBase(activityKey(heldPick.activity.id)),
												}
											: null
									}
									idBase={ids}
									name={typed.name ?? ""}
									nameField={nameRegistration}
									onCategory={(next) =>
										setValue("categoryId", next, {
											shouldValidate: isSubmitted,
										})
									}
									onRecordedBy={(next) =>
										setValue("recordedBy", next, {
											shouldValidate: isSubmitted,
										})
									}
									recordedBy={typed.recordedBy ?? ""}
								/>
							) : null}
							{BASE_NOTE[baseKey] ? (
								<p className="text-note text-muted-foreground">
									{BASE_NOTE[baseKey]}
								</p>
							) : null}
							{baseKey === "" ? null : (
								<RowConditions
									activity={picked?.activity ?? null}
									countDays={countDays}
									detailsRefusal={detailsRefusal}
									forEveryN={typed.forEveryN ?? ""}
									idBase={ids}
									minApi={
										baseKey === ISSUED
											? {
													registration: minApiRegistration,
													error: errors.minApi?.message,
												}
											: null
									}
									occupation={
										pickingClients ? (
											<OccupationField
												{...clients.occupationProps}
												idBase={ids}
												occupations={occupations}
											/>
										) : null
									}
									onCountDays={setCountDays}
									onVariants={pickVariants}
									variantIds={variantIds}
								/>
							)}
							{pickingClients ? (
								<ClientHistoryFields {...clients.historyProps} idBase={ids} />
							) : null}

							<PointsSentence
								dailyCap={{
									registration: register("dailyCap"),
									value: typed.dailyCap ?? "",
									error: errors.dailyCap?.message,
								}}
								forEveryN={{
									registration: register("forEveryN"),
									value: typed.forEveryN ?? "",
									error: errors.forEveryN?.message,
								}}
								idBase={ids}
								name={baseName}
								onClearCap={(ceiling) =>
									setValue(ceiling === "daily" ? "dailyCap" : "totalCap", "", {
										shouldValidate: isSubmitted,
									})
								}
								pointsEach={{
									registration: {
										...pointsRegistration,
										onChange: (event) => {
											typedPoints.current = true;
											return pointsRegistration.onChange(event);
										},
									},
									value: typed.pointsEach ?? "",
									error: errors.pointsEach?.message,
								}}
								totalCap={{
									registration: register("totalCap"),
									value: typed.totalCap ?? "",
									error: errors.totalCap?.message,
								}}
							/>

							{groups.length === 0 ? null : (
								<Field className="gap-1.5">
									<FieldLabel htmlFor={`${ids}-group`}>Group</FieldLabel>
									<Select onValueChange={setGroupId} value={groupId}>
										<SelectTrigger
											className="w-full px-3 data-[size=default]:h-10"
											id={`${ids}-group`}
										>
											{/* the role sits on a child: the vendored trigger sets its own size */}
											<SelectValue className="text-ui" />
										</SelectTrigger>
										<SelectContent>
											<SelectGroup>
												{groups.map((group) => (
													<SelectItem key={group.id} value={group.id}>
														{group.name}
													</SelectItem>
												))}
												<SelectItem value={NO_GROUP}>No group</SelectItem>
											</SelectGroup>
										</SelectContent>
									</Select>
								</Field>
							)}

							{poster === null ? null : (
								<p className="flex flex-wrap items-center gap-2.5">
									<span className="text-ui font-semibold">{poster}</span>
									{previewChips.map((detail) => (
										<span className={chip} key={detail}>
											{detail}
										</span>
									))}
								</p>
							)}
						</div>
					</div>

					<DialogFooter className="flex-none flex-row flex-wrap items-center justify-end gap-2 px-6 pt-4.5 pb-6 shadow-[inset_0_1px_0_0_var(--border-default)] sm:justify-end">
						<div className="mr-auto empty:hidden" role="alert">
							{unplaced ? (
								<FieldMessage id={rootId}>{unplaced}</FieldMessage>
							) : errors.root?.message ? (
								<FieldMessage id={rootId}>{errors.root.message}</FieldMessage>
							) : null}
						</div>
						{unplaced ? (
							<DialogClose asChild>
								<Button
									aria-describedby={rootId}
									className="h-10 px-4.5"
									type="button"
								>
									Close
								</Button>
							</DialogClose>
						) : (
							<>
								<DialogClose asChild>
									<Button
										className="h-10 border-input px-4.5"
										type="button"
										variant="outline"
									>
										Cancel
									</Button>
								</DialogClose>
								<SaveButton
									held={isSubmitting}
									label="Add row"
									refusalId={errors.root ? rootId : undefined}
									saved={false}
									saving={isSubmitting}
									savingLabel="Adding…"
								/>
							</>
						)}
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/**
 * the activity a row is made on, made here: its name, the category it joins and who logs it — the
 * catalogue's own three, so it lands there like any other and later challenges can pick it
 */
function NewActivityFields({
	catalogue,
	idBase,
	name,
	categoryId,
	recordedBy,
	nameField,
	categoryField,
	errors,
	heldPick,
	onCategory,
	onRecordedBy,
}: {
	catalogue: CatalogueCategory[];
	idBase: string;
	name: string;
	categoryId: string;
	recordedBy: RecordedByInput | "";
	nameField: UseFormRegisterReturn<"name">;
	/** registered for its ref alone, so a failed submit can focus the picker */
	categoryField: UseFormRegisterReturn<"categoryId">;
	errors: { name?: string; categoryId?: string; recordedBy?: string };
	/** the activity the typed name belongs to, where the list holds it */
	heldPick: { name: string; onPick: () => void } | null;
	onCategory: (categoryId: string) => void;
	onRecordedBy: (recordedBy: RecordedByInput | "") => void;
}) {
	const id = (part: string) => `${idBase}-new-${part}`;
	const category = catalogue.find((one) => one.id === categoryId)?.name;
	return (
		<div className="flex flex-col gap-4">
			<div className="grid gap-4 md:grid-cols-2">
				<Field
					className="gap-1.5"
					data-invalid={errors.name ? true : undefined}
				>
					<FieldLabel htmlFor={id("name")}>Name</FieldLabel>
					<Input
						{...nameField}
						aria-describedby={errors.name ? id("name-error") : undefined}
						aria-invalid={errors.name ? true : undefined}
						autoComplete="off"
						className={box}
						id={id("name")}
						placeholder="Morning huddle"
					/>
					{errors.name ? (
						<FieldMessage id={id("name-error")}>{errors.name}</FieldMessage>
					) : null}
					{heldPick ? (
						<Button
							className="h-10 self-start border-input px-3.5"
							onClick={heldPick.onPick}
							type="button"
							variant="outline"
						>
							Use {heldPick.name} instead
						</Button>
					) : null}
				</Field>
				<Field
					className="gap-1.5"
					data-invalid={errors.categoryId ? true : undefined}
				>
					<FieldLabel htmlFor={id("category")}>Category</FieldLabel>
					<Select onValueChange={onCategory} value={categoryId}>
						<SelectTrigger
							aria-describedby={
								errors.categoryId ? id("category-error") : undefined
							}
							aria-invalid={errors.categoryId ? true : undefined}
							className="w-full px-3 data-[size=default]:h-10 data-placeholder:text-(--text-placeholder)"
							id={id("category")}
							ref={categoryField.ref}
						>
							<SelectValue
								className="text-ui"
								placeholder="Choose a category"
							/>
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{catalogue.map((one) => (
									<SelectItem key={one.id} value={one.id}>
										{one.name}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
					{errors.categoryId ? (
						<FieldMessage id={id("category-error")}>
							{errors.categoryId}
						</FieldMessage>
					) : null}
				</Field>
			</div>
			<FieldSet className="gap-1.5">
				<FieldLegend className="mb-0" id={id("recorded-by")} variant="label">
					Who logs it
				</FieldLegend>
				<SegmentGroup
					aria-describedby={
						errors.recordedBy ? id("recorded-by-error") : undefined
					}
					aria-labelledby={id("recorded-by")}
					className="h-10 w-full bg-muted p-1 md:w-1/2"
					onValueChange={(value) => onRecordedBy(value as RecordedByInput | "")}
					spacing={1}
					type="single"
					value={recordedBy}
				>
					{(["agent", "unit"] as const).map((who) => (
						<ToggleGroupItem className={segmentOption} key={who} value={who}>
							{RECORDED_BY_LABEL[who]}
						</ToggleGroupItem>
					))}
				</SegmentGroup>
				{errors.recordedBy ? (
					<FieldMessage id={id("recorded-by-error")}>
						{errors.recordedBy}
					</FieldMessage>
				) : null}
			</FieldSet>
			<p className="text-note text-muted-foreground">
				{name.trim() || "It"} joins {category ?? "the category you pick"} for
				the whole unit, so agents can log it and later challenges can pick it.
			</p>
		</div>
	);
}
