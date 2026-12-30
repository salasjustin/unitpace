import { zodResolver } from "@hookform/resolvers/zod";
import { type FormEvent, useId, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import type {
	CatalogueActivity,
	Occupation,
} from "@/activity/catalogue.server";
import { isClientStep } from "@/activity/funnels";
import type {
	ChallengeRowDetail,
	EditChallengeRow,
	EditChallengeRowResult,
} from "@/challenge/compose-challenge.server";
import { FieldMessage } from "@/components/form/field-message";
import { SaveButton } from "@/components/form/save";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { challengeRefusal, SAVE_FAILED } from "./challenge-refusals";
import {
	ClientHistoryFields,
	clientToSend,
	OccupationField,
	useClientConditions,
} from "./client-conditions";
import { RowConditions } from "./row-conditions";
import { asText, minApiBox, minApiText } from "./rows";

const floorForm = z.object({ minApi: minApiText });

export interface RowDetailsDialogProps {
	row: ChallengeRowDetail;
	/** the row's name as its cell reads it */
	name: string;
	/** the row's activity as the catalogue holds it; null for a step base, or an activity since removed */
	activity: CatalogueActivity | null;
	/** the unit's occupation list, which a client-step row can narrow its clients to */
	occupations: Occupation[];
	/** the edit replaces every dial, variant and condition, so the row's own dials go with it */
	onEdit: (
		rowId: string,
		row: Omit<EditChallengeRow, "actor" | "rowId">,
	) => Promise<EditChallengeRowResult>;
	onOpenChange: (open: boolean) => void;
}

/**
 * a composed row's details, changed after it was added: its variants, its day, whether it counts
 * days, on an issued row its api floor, and on a client step which clients it pays for. open while mounted, so each opening starts from the row
 */
export function RowDetailsDialog({
	row,
	name,
	activity,
	occupations,
	onEdit,
	onOpenChange,
}: RowDetailsDialogProps) {
	const ids = useId();
	const rootId = `${ids}-root`;
	const [variantIds, setVariantIds] = useState(() =>
		row.variants.map((variant) => variant.id),
	);
	const [countDays, setCountDays] = useState(row.rule.countDays);
	const [detailsRefusal, setDetailsRefusal] = useState<string | null>(null);
	const clients = useClientConditions(row.client);
	const issued = row.funnelStep === "issued";
	const pickingClients = isClientStep(row.funnelStep);
	const { register, handleSubmit, setError, clearErrors, formState } = useForm<
		z.input<typeof floorForm>,
		unknown,
		z.output<typeof floorForm>
	>({
		resolver: zodResolver(floorForm),
		defaultValues: { minApi: minApiBox(row.rule.minApi) },
	});
	const { errors, isSubmitting } = formState;

	const save = handleSubmit(async ({ minApi }) => {
		try {
			// the dials as stored now: a dial typed in the row saved as focus left it for this dialog
			const result = await onEdit(row.id, {
				pointsEach: row.pointsEach,
				forEveryN: row.forEveryN,
				dailyCap: row.dailyCap,
				totalCap: row.totalCap,
				variantIds,
				rule: { countDays, minApi: issued ? minApi : null },
				// always sent: left out, the write would keep conditions this dialog shows cleared
				client: pickingClients ? clientToSend(clients.client) : null,
			});
			if (result.ok) {
				onOpenChange(false);
				return;
			}
			if (result.reason === "variant_not_on_activity") {
				setDetailsRefusal(challengeRefusal(result));
				return;
			}
			if (result.reason === "min_api_not_on_issued" && issued) {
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
		if (isSubmitting) {
			event.preventDefault();
			return;
		}
		if (pickingClients && !clients.passes()) {
			event.preventDefault();
			return;
		}
		void save(event);
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="flex max-h-(--dialog-max-h) flex-col gap-0 p-0 sm:max-w-(--dialog-w-wide)"
			>
				<DialogHeader className="flex-none px-6 pt-6 pr-12 pb-4.5 shadow-(--divider-bottom)">
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Details of {name}</span>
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
					<div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-6">
						<RowConditions
							activity={activity}
							countDays={countDays}
							detailsRefusal={detailsRefusal}
							forEveryN={asText(row.forEveryN)}
							idBase={ids}
							minApi={
								issued
									? {
											registration: register("minApi"),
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
							onVariants={(next) => {
								setVariantIds(next);
								setDetailsRefusal(null);
							}}
							variantIds={variantIds}
						/>
						{pickingClients ? (
							<ClientHistoryFields {...clients.historyProps} idBase={ids} />
						) : null}
					</div>
					<DialogFooter className="flex-none flex-row flex-wrap items-center justify-end gap-2 px-6 pt-4.5 pb-6 shadow-[inset_0_1px_0_0_var(--border-default)] sm:justify-end">
						<div className="mr-auto empty:sr-only" role="alert">
							{errors.root?.message ? (
								<FieldMessage id={rootId}>{errors.root.message}</FieldMessage>
							) : null}
						</div>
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
							label="Save"
							refusalId={errors.root ? rootId : undefined}
							saved={false}
							saving={isSubmitting}
						/>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
