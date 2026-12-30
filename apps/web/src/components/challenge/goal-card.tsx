import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { type Resolver, useForm } from "react-hook-form";
import type {
	ChallengeGoal,
	ChallengeSummary,
	ChallengeWriteResult,
} from "@/challenge/compose-challenge.server";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	SaveButton,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { refusalLine, SAVE_FAILED } from "./challenge-refusals";
import {
	type GoalText,
	type GoalValues,
	goalForm,
	goalText,
	sameGoal,
} from "./goal-form";

export interface GoalCardProps {
	challenge: Pick<ChallengeSummary, "goal" | "prize">;
	onSetGoal: (goal: ChallengeGoal | null) => Promise<ChallengeWriteResult>;
	onSetPrize: (prize: string | null) => Promise<ChallengeWriteResult>;
}

// through cn so the conformance gate sees these class names; a bare string const is invisible to it
const box = cn("h-10 w-full px-3", invalidControl);

/**
 * the goal the standings read against, and what the challenge is worth in the um’s words. one
 * save, but each is its own write and only a changed one is sent, so a stale screen never
 * overwrites the other
 */
export function GoalCard({ challenge, onSetGoal, onSetPrize }: GoalCardProps) {
	const ids = useId();
	const saved = useSaveConfirmation();
	const {
		register,
		handleSubmit,
		getValues,
		reset,
		setError,
		clearErrors,
		formState,
	} = useForm<GoalText, unknown, GoalValues>({
		// the transform returns the write shapes, which the resolver typing cannot follow
		resolver: zodResolver(goalForm) as Resolver<GoalText, unknown, GoalValues>,
		defaultValues: goalText(challenge),
	});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async ({ goal, prize }) => {
		clearErrors("root");
		try {
			const aimed = sameGoal(goal, challenge.goal)
				? null
				: await onSetGoal(goal);
			const worded = prize === challenge.prize ? null : await onSetPrize(prize);
			const refusal =
				(aimed && refusalLine(aimed)) ?? (worded && refusalLine(worded));
			if (refusal) {
				setError("root", { message: refusal });
				return;
			}
			reset(getValues());
			saved.confirm();
		} catch {
			setError("root", { message: SAVE_FAILED });
		}
	});

	const pointsError = errors.points?.message;
	const prizeError = errors.prize?.message;

	return (
		<section
			aria-label="Goal and prize"
			className="rounded-md bg-card p-5 shadow-(--ring-default)"
		>
			<SaveForm
				className="grid gap-4 md:grid-cols-4"
				held={held}
				onEdit={() => {
					saved.clear();
					if (errors.root) clearErrors("root");
				}}
				onSubmit={save}
			>
				<Field
					className="gap-1.5"
					data-invalid={pointsError ? true : undefined}
				>
					<FieldLabel htmlFor={`${ids}-points`}>Goal per agent, pts</FieldLabel>
					<Input
						{...register("points")}
						aria-describedby={pointsError ? `${ids}-points-error` : undefined}
						aria-invalid={pointsError ? true : undefined}
						autoComplete="off"
						className={box}
						id={`${ids}-points`}
						inputMode="numeric"
						placeholder="none"
					/>
					{pointsError ? (
						<FieldMessage id={`${ids}-points-error`}>
							{pointsError}
						</FieldMessage>
					) : null}
				</Field>
				<Field
					className="gap-1.5 md:col-span-3"
					data-invalid={prizeError ? true : undefined}
				>
					<FieldLabel htmlFor={`${ids}-prize`}>Prize</FieldLabel>
					<Input
						{...register("prize")}
						aria-describedby={prizeError ? `${ids}-prize-error` : undefined}
						aria-invalid={prizeError ? true : undefined}
						autoComplete="off"
						className={box}
						id={`${ids}-prize`}
						placeholder="none"
					/>
					{prizeError ? (
						<FieldMessage id={`${ids}-prize-error`}>{prizeError}</FieldMessage>
					) : null}
				</Field>
				<div className="flex flex-col items-start gap-1.5 md:col-span-4 md:items-end">
					<SaveButton
						held={held}
						label="Save"
						refusalId={errors.root ? `${ids}-root` : undefined}
						saved={saved.showing}
						saving={isSubmitting}
					/>
					{errors.root?.message ? (
						<FieldMessage id={`${ids}-root`}>
							{errors.root.message}
						</FieldMessage>
					) : null}
				</div>
			</SaveForm>
		</section>
	);
}
