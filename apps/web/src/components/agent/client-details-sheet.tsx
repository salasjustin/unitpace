import { PencilIcon } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import type { ClientPage } from "@/clients/clients.server";
import { saveHeld } from "@/components/form/save";
import { ScrollFade } from "@/components/scroll-fade";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import {
	type ClientDetailsEntry,
	ClientDetailsFields,
	detailsEntry,
	type Refusal,
	useClientDetailsForm,
	type WriteOutcome,
} from "./client-form-fields";
import {
	ClientSheetContent,
	outcomeOf,
	RefusalSlot,
	SheetFoot,
	SheetHead,
} from "./client-sheet";

export interface ClientDetailsSheetProps {
	client: ClientPage;
	onSaveDetails: (details: ClientDetailsEntry) => Promise<WriteOutcome>;
}

/**
 * the one edit a client's record has. the presentation is where these are normally filled in, so
 * this is the way back to a mistyped alias or a job the agent has since learned — and the way to
 * fill in what the appointment sheet was left blank on (ticket t9, handed over by t3 and t5).
 */
export function ClientDetailsSheet({
	client,
	onSaveDetails,
}: ClientDetailsSheetProps) {
	const [open, setOpen] = useState(false);

	return (
		<Sheet onOpenChange={setOpen} open={open}>
			<SheetTrigger asChild>
				{/* sits on the heading's first line: the negative block margin hangs the 44px target past
				    the heading's line instead of growing it */}
				<Button
					className="-my-1.5 size-11 shrink-0"
					size="icon-lg"
					type="button"
					variant="ghost"
				>
					<PencilIcon aria-hidden="true" className="size-5" />
					<span className="sr-only">Edit details</span>
				</Button>
			</SheetTrigger>
			<ClientSheetContent>
				{/* mounted only while open, so every opening seeds from the page's own fresh read */}
				<DetailsBody
					client={client}
					onDone={() => setOpen(false)}
					onSaveDetails={onSaveDetails}
				/>
			</ClientSheetContent>
		</Sheet>
	);
}

function DetailsBody({
	client,
	onSaveDetails,
	onDone,
}: ClientDetailsSheetProps & { onDone: () => void }) {
	const idBase = useId();
	const refusalId = `${idBase}-refusal`;
	const firstJob = useRef<HTMLButtonElement>(null);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const form = useClientDetailsForm(client);
	const { formState } = form;
	const { isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = form.handleSubmit(async (values) => {
		setRefusal(null);
		const refused = await outcomeOf(() => onSaveDetails(detailsEntry(values)));
		// the page re-reads and the header carries the saved words; nothing is left to confirm here
		if (refused === null) return onDone();
		setRefusal(refused);
		if (refused.at === "job") firstJob.current?.focus();
	});

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			noValidate
			onSubmit={(event: FormEvent<HTMLFormElement>) => {
				if (held) {
					event.preventDefault();
					return;
				}
				void save(event);
			}}
		>
			<SheetHead title="Details" />
			<ScrollFade className="min-h-0 flex-1 px-4">
				<div className="flex flex-col gap-4.5 pb-4.5">
					<ClientDetailsFields
						form={form}
						idBase={idBase}
						jobRef={firstJob}
						occupations={client.occupations}
						refusalId={refusal?.at === "job" ? refusalId : undefined}
					/>
					<RefusalSlot at="job" id={refusalId} refusal={refusal} />
				</div>
			</ScrollFade>
			<SheetFoot
				held={held}
				label="Save"
				refusal={refusal}
				refusalId={refusalId}
				saving={isSubmitting}
			/>
		</form>
	);
}
