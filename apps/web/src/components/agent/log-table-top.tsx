import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	SAVE_FAILED,
	tableTopRefusal,
} from "@/components/recruit/recruit-refusals";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { openMonthStart } from "@/lib/manila-month";
import { cn } from "@/lib/utils";
import type { LogTableTopResult } from "@/recruit/recruit-record.server";

const NO_DATE = "Pick a date.";

export interface LogTableTopDialogProps {
	recruit: { id: string; name: string };
	/** manila yyyy-mm-dd: the day the form opens on, and the last it takes */
	today: string;
	onLog: (entry: {
		recruitId: string;
		doneOn: string;
	}) => Promise<LogTableTopResult>;
	onOpenChange: (open: boolean) => void;
}

const box = cn("h-11 w-full px-3 pointer-fine:h-10", invalidControl);
const dismiss = cn("h-10 border-input px-4.5");
const press = cn("h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)");

/** a table top the agent sat with their recruit: its day, which closes the career preview */
export function LogTableTopDialog({
	recruit,
	today,
	onLog,
	onOpenChange,
}: LogTableTopDialogProps) {
	const ids = { date: useId(), dateError: useId(), pressError: useId() };
	const [doneOn, setDoneOn] = useState(today);
	const [dateRefusal, setDateRefusal] = useState<string | null>(null);
	const [pressRefusal, setPressRefusal] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const dateBox = useRef<HTMLInputElement>(null);

	const refuseDate = (message: string) => {
		// committed first, so the box is marked and described as focus lands on it
		flushSync(() => setDateRefusal(message));
		dateBox.current?.focus();
	};

	const save = async () => {
		if (saving) return;
		setPressRefusal(null);
		if (doneOn === "") return refuseDate(NO_DATE);
		if (doneOn > today)
			return refuseDate(tableTopRefusal({ ok: false, reason: "future_day" }));
		if (doneOn < openMonthStart(today))
			return refuseDate(tableTopRefusal({ ok: false, reason: "month_closed" }));
		setSaving(true);
		try {
			const answer = await onLog({ recruitId: recruit.id, doneOn });
			if (answer.ok) {
				toast.success(`Table top logged for ${recruit.name}.`);
				onOpenChange(false);
				return;
			}
			if (answer.reason === "future_day" || answer.reason === "month_closed")
				refuseDate(tableTopRefusal(answer));
			else setPressRefusal(tableTopRefusal(answer));
		} catch {
			setPressRefusal(SAVE_FAILED);
		} finally {
			setSaving(false);
		}
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		void save();
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-describedby={undefined}
				className="gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Log table top, {recruit.name}</span>
					</DialogTitle>
				</DialogHeader>
				<form className="flex flex-col gap-4.5" noValidate onSubmit={submit}>
					<div className="flex flex-col gap-1.5">
						<label className="text-label" htmlFor={ids.date}>
							Date
						</label>
						<Input
							aria-describedby={dateRefusal ? ids.dateError : undefined}
							aria-invalid={dateRefusal !== null || undefined}
							className={box}
							id={ids.date}
							max={today}
							min={openMonthStart(today)}
							onChange={(event) => {
								setDoneOn(event.target.value);
								setDateRefusal(null);
								setPressRefusal(null);
							}}
							ref={dateBox}
							type="date"
							value={doneOn}
						/>
						{dateRefusal ? (
							<FieldMessage id={ids.dateError}>{dateRefusal}</FieldMessage>
						) : null}
					</div>

					{pressRefusal ? (
						<FieldMessage id={ids.pressError}>{pressRefusal}</FieldMessage>
					) : null}

					<DialogFooter className="flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button className={dismiss} type="button" variant="outline">
								Cancel
							</Button>
						</DialogClose>
						<Button
							aria-busy={saving}
							aria-describedby={pressRefusal ? ids.pressError : undefined}
							aria-disabled={saving}
							className={press}
							type="submit"
						>
							{saving ? "Logging…" : "Log"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
