import {
	type BaseSyntheticEvent,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** how long a save holds its confirmation before it passes; the system carries no motion tokens */
const CONFIRMATION_SHOWS_FOR_MS = 2000;

export interface SaveConfirmation {
	/** true while the press reads its confirmation instead of its label */
	showing: boolean;
	/** the save landed */
	confirm: () => void;
	/** the form has moved past the save the confirmation reported */
	clear: () => void;
}

/**
 * the brief confirmation a save shows and then lets go of on its own (spec/product.md §6). an edit
 * takes it away early through `clear`, so the word never outlives the save it stands for.
 */
export function useSaveConfirmation(): SaveConfirmation {
	const [showing, setShowing] = useState(false);

	useEffect(() => {
		if (!showing) return;
		const passing = setTimeout(
			() => setShowing(false),
			CONFIRMATION_SHOWS_FOR_MS,
		);
		return () => clearTimeout(passing);
	}, [showing]);

	return {
		showing,
		confirm: () => setShowing(true),
		clear: () => setShowing(false),
	};
}

/**
 * the save is held while nothing has been edited, and while the last press is still in flight. both
 * properties are read here unconditionally: `formState` is a proxy that subscribes to whatever the
 * render touched, so a short-circuit past one would leave the press stuck at the state it mounted in.
 */
export function saveHeld({
	isDirty,
	isSubmitting,
}: {
	isDirty: boolean;
	isSubmitting: boolean;
}): boolean {
	return !isDirty || isSubmitting;
}

/**
 * a form whose save is held rather than disabled. `disabled` drops focus off the button the user is
 * standing on and announces the label change to nobody, so the press is taken here and dropped.
 */
export function SaveForm({
	held,
	onSubmit,
	onEdit,
	className,
	children,
}: {
	/** nothing edited yet, or the last press still in flight */
	held: boolean;
	/** the press, handed on as react-hook-form's `handleSubmit` takes it */
	onSubmit: (event: BaseSyntheticEvent) => Promise<void>;
	onEdit: () => void;
	className?: string;
	children: ReactNode;
}) {
	return (
		<form
			className={cn("flex flex-col gap-4.5", className)}
			noValidate
			onChange={onEdit}
			onSubmit={(event) => {
				if (held) event.preventDefault();
				else void onSubmit(event);
			}}
		>
			{children}
		</form>
	);
}

/**
 * the press a form is saved by: it reports its own outcome in place, because the eye is already on
 * the button. a refusal no box carries is drawn beside it and pointed at through `refusalId`.
 */
export function SaveButton({
	label,
	savingLabel = "Saving…",
	savedLabel = "Saved",
	held,
	saving,
	saved,
	refusalId,
	icon,
	of,
}: {
	label: string;
	savingLabel?: string;
	savedLabel?: string;
	held: boolean;
	saving: boolean;
	saved: boolean;
	refusalId?: string;
	icon?: ReactNode;
	/** what a repeated press saves, heard after its label and never drawn: *Save FB wall* */
	of?: string;
}) {
	return (
		<Button
			aria-busy={saving}
			aria-describedby={refusalId}
			aria-disabled={held}
			className="h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)"
			type="submit"
		>
			{icon}
			{saving ? savingLabel : saved ? savedLabel : label}
			{/* the space sits outside the span: a name trims each child's own edges */}
			{of === undefined ? null : (
				<>
					{" "}
					<span className="sr-only">{of}</span>
				</>
			)}
		</Button>
	);
}

/**
 * the card's own save, held to its own width. a refusal no box carries is drawn beside the press —
 * a root error names no control, so submit-time focus would skip right past it
 */
export function CardSave({
	label,
	held,
	saving,
	saved,
	refusal,
	errorId,
}: {
	label: string;
	held: boolean;
	saving: boolean;
	saved: boolean;
	refusal?: string;
	errorId: string;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex">
				<SaveButton
					held={held}
					label={label}
					refusalId={refusal ? errorId : undefined}
					saved={saved}
					saving={saving}
				/>
			</div>
			{refusal ? <FieldMessage id={errorId}>{refusal}</FieldMessage> : null}
		</div>
	);
}
