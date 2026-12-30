import { ToggleGroup } from "radix-ui";
import type { ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import type { CatalogueActivity } from "@/activity/catalogue.server";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const axisLabel = (axis: string | null) =>
	axis === null ? "Detail" : axis.charAt(0).toUpperCase() + axis.slice(1);

const describedBy = (...ids: (string | null)[]) =>
	ids.filter(Boolean).join(" ") || undefined;

/** the variants picked, in the catalogue's order, which is the order the row's chips read in */
const inCatalogueOrder = (
	activity: CatalogueActivity,
	variantIds: readonly string[],
): string[] =>
	activity.axes
		.flatMap((axis) => axis.variants)
		.filter((variant) => variantIds.includes(variant.id))
		.map((variant) => variant.id);

export interface RowConditionsProps {
	idBase: string;
	/** the activity whose axes the details come from; a step base, or one made here, has none */
	activity: CatalogueActivity | null;
	variantIds: readonly string[];
	/** the whole new set, and the variant the press picked — null where it took one away */
	onVariants: (variantIds: string[], picked: string | null) => void;
	countDays: boolean;
	onCountDays: (countDays: boolean) => void;
	/** the row's *for every* box as typed, which the count-days line reads with */
	forEveryN: string;
	/** the refused details, drawn under them */
	detailsRefusal?: string | null;
	/** the api floor's box; only an issued row is given one */
	minApi?: { registration: UseFormRegisterReturn; error?: string } | null;
	/** the client's occupation, drawn among the details; only a client-step row is given one */
	occupation?: ReactNode;
}

/**
 * what narrows a row beyond its base: a detail per question the activity asks, all of them holding
 * at once; the client's occupation; each day counted once; and on an issued
 * row, the least api a case carries. a log answers each question once, so each question takes one
 * pick or none
 */
export function RowConditions({
	idBase,
	activity,
	variantIds,
	onVariants,
	countDays,
	onCountDays,
	forEveryN,
	detailsRefusal,
	minApi,
	occupation,
}: RowConditionsProps) {
	const id = (part: string) => `${idBase}-conditions-${part}`;
	const hasAxes = activity !== null && activity.axes.length > 0;
	const every = Number(forEveryN.trim());
	const batch =
		forEveryN.trim() !== "" && Number.isInteger(every) && every > 1
			? every
			: null;

	return (
		<div className="flex flex-col gap-4">
			<span className="font-display text-h4" id={id("head")}>
				Details
			</span>
			{hasAxes ? (
				<fieldset
					aria-describedby={describedBy(
						id("details-help"),
						detailsRefusal ? id("details-refusal") : null,
					)}
					aria-labelledby={id("head")}
					className="flex min-w-0 flex-col gap-4"
				>
					<span
						className="text-note text-muted-foreground"
						id={id("details-help")}
					>
						Pick none to pay for any {activity.name}. Pick several and all of
						them must be true.
					</span>
					{activity.axes.map((axis, at) => {
						const labelId = id(`axis-${at}`);
						const here =
							axis.variants.find((variant) => variantIds.includes(variant.id))
								?.id ?? "";
						const others = variantIds.filter(
							(one) => !axis.variants.some((variant) => variant.id === one),
						);
						return (
							<div
								className="flex flex-col gap-1.5"
								key={axis.axis ?? "detail"}
							>
								<span className="text-note font-medium" id={labelId}>
									{axisLabel(axis.axis)}
								</span>
								<ToggleGroup.Root
									aria-labelledby={labelId}
									className="flex flex-wrap gap-1.5"
									onValueChange={(next) =>
										onVariants(
											inCatalogueOrder(
												activity,
												next === "" ? others : [...others, next],
											),
											next === "" ? null : next,
										)
									}
									type="single"
									value={here}
								>
									{axis.variants.map((variant) => (
										<ToggleGroup.Item
											className={choicePill}
											key={variant.id}
											value={variant.id}
										>
											{variant.name}
										</ToggleGroup.Item>
									))}
								</ToggleGroup.Root>
							</div>
						);
					})}
					{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
					<div className="empty:sr-only" role="alert">
						{detailsRefusal ? (
							<FieldMessage id={id("details-refusal")}>
								{detailsRefusal}
							</FieldMessage>
						) : null}
					</div>
				</fieldset>
			) : null}

			{occupation}

			<div className="flex flex-col gap-1">
				<label className="flex min-h-10 items-center gap-2 text-ui">
					<input
						aria-describedby={id("count-days-help")}
						checked={countDays}
						className="size-4.5 shrink-0 accent-primary"
						onChange={(event) => onCountDays(event.target.checked)}
						type="checkbox"
					/>
					Count each day once
				</label>
				<span
					className="text-caption text-muted-foreground"
					id={id("count-days-help")}
				>
					{batch === null
						? "Several on one day count as one."
						: `Several on one day count as one, so for every ${batch} is ${batch} different days.`}
				</span>
			</div>

			{minApi ? (
				<MinApiField
					error={minApi.error}
					id={id("min-api")}
					registration={minApi.registration}
				/>
			) : null}
		</div>
	);
}

/** the least api a case must carry, typed in pesos; the pesos sign is drawn, never announced */
function MinApiField({
	id,
	registration,
	error,
}: {
	id: string;
	registration: UseFormRegisterReturn;
	error?: string;
}) {
	return (
		<Field className="gap-1.5" data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor={id}>
				{/* the role sits on a child: the vendored label's cn would drop it */}
				<span className="text-note font-medium">Minimum API per case</span>
			</FieldLabel>
			<div className="relative flex items-center md:w-1/2">
				<span
					aria-hidden="true"
					className="absolute left-3 text-ui text-muted-foreground"
				>
					₱
				</span>
				<Input
					{...registration}
					aria-describedby={describedBy(
						error ? `${id}-error` : null,
						`${id}-help`,
					)}
					aria-invalid={error ? true : undefined}
					autoComplete="off"
					className={cn("h-10 pr-3 pl-7", invalidControl)}
					id={id}
					inputMode="decimal"
					placeholder="none"
				/>
			</div>
			{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
			<FieldDescription id={`${id}-help`}>
				{/* the role sits on a child: the vendored description's cn would drop it */}
				<span className="text-caption font-regular">
					Read from the PRISM import, per policy. Empty counts every case.
				</span>
			</FieldDescription>
		</Field>
	);
}
