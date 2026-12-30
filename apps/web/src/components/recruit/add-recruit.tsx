import { ChevronDownIcon } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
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
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	type AgentChoice,
	AgentChoiceList,
} from "@/components/um/agent-choice-list";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type {
	AddRecruitResult,
	AddUnitRecruitResult,
} from "@/recruit/off-app.server";
import { addRecruitRefusal, SAVE_FAILED } from "./recruit-refusals";

const NO_NAME = "Enter their name.";
const NO_AGENT = "Pick the agent who invited them.";
const PICK_AGENT = "Pick an agent";

/** the reasons the inviting agent answers for, so the picker carries them */
const AT_AGENT = new Set(["unknown_agent", "delisted_agent"]);

export type AddRecruitProps =
	/** the agent's own: whoever they add is theirs */
	| {
			agents?: undefined;
			onAdd: (entry: { name: string }) => Promise<AddRecruitResult>;
			className?: string;
	  }
	/** the um's: the agent who invited them is picked */
	| {
			/** the unit's agents by name, as `unitAlphabet` orders them */
			agents: readonly AgentChoice[];
			onAdd: (entry: {
				name: string;
				invitedBy: string;
			}) => Promise<AddUnitRecruitResult>;
			className?: string;
	  };

/** someone not on the app, added by name: the press, and the form it opens */
export function AddRecruit(props: AddRecruitProps) {
	const [open, setOpen] = useState(false);
	useFocusReturn(open);
	return (
		<>
			<Button
				className={cn("h-11 px-4 pointer-fine:h-10", props.className)}
				onClick={() => setOpen(true)}
				type="button"
			>
				Add recruit
			</Button>
			{open ? (
				<AddRecruitDialog {...props} onClose={() => setOpen(false)} />
			) : null}
		</>
	);
}

type Missing = { name: boolean; agent: boolean };

const box = cn("h-11 w-full px-3 pointer-fine:h-10", invalidControl);
const dismiss = cn("h-10 border-input px-4.5");
const press = cn("h-10 px-4.5 aria-disabled:opacity-(--overlay-disabled)");

function AddRecruitDialog(props: AddRecruitProps & { onClose: () => void }) {
	const { agents, onClose } = props;
	const ids = {
		name: useId(),
		agentLabel: useId(),
		agentValue: useId(),
		nameError: useId(),
		agentError: useId(),
		pressError: useId(),
	};
	const [name, setName] = useState("");
	const [invitedBy, setInvitedBy] = useState<string | null>(null);
	const [picking, setPicking] = useState(false);
	const [missing, setMissing] = useState<Missing>({
		name: false,
		agent: false,
	});
	const [refusal, setRefusal] = useState<string | null>(null);
	const [refusedAtAgent, setRefusedAtAgent] = useState(false);
	const [saving, setSaving] = useState(false);
	const nameBox = useRef<HTMLInputElement>(null);
	const agentBox = useRef<HTMLButtonElement>(null);

	const picked = agents?.find((agent) => agent.agentCode === invitedBy);
	const agentInvalid = missing.agent || refusedAtAgent;
	const pressRefused = refusal !== null && !refusedAtAgent;

	const edited = () => {
		setRefusal(null);
		setRefusedAtAgent(false);
	};

	const save = async () => {
		if (saving) return;
		const typed = name.trim();
		const gaps: Missing = {
			name: typed === "",
			agent: agents !== undefined && invitedBy === null,
		};
		if (gaps.name || gaps.agent) {
			// committed first, so the field is marked and described as focus lands on it
			flushSync(() => setMissing(gaps));
			(gaps.name ? nameBox : agentBox).current?.focus();
			return;
		}
		setSaving(true);
		edited();
		try {
			const answer =
				props.agents === undefined
					? await props.onAdd({ name: typed })
					: // the gap check above has held a submit with no agent picked
						await props.onAdd({ name: typed, invitedBy: invitedBy as string });
			if (answer.ok) {
				toast.success(`${typed} added.`);
				onClose();
				return;
			}
			const atAgent = AT_AGENT.has(answer.reason);
			flushSync(() => {
				setRefusal(addRecruitRefusal(answer));
				setRefusedAtAgent(atAgent);
			});
			if (atAgent) agentBox.current?.focus();
		} catch {
			setRefusal(SAVE_FAILED);
		} finally {
			setSaving(false);
		}
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		void save();
	};

	return (
		<Dialog
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
			open
		>
			<DialogContent
				aria-describedby={undefined}
				className="gap-4.5 sm:max-w-(--dialog-w)"
			>
				<DialogHeader>
					<DialogTitle>
						{/* the role sits on a child: the vendored title's cn would drop it */}
						<span className="text-h4">Add recruit</span>
					</DialogTitle>
				</DialogHeader>
				<form className="flex flex-col gap-4.5" noValidate onSubmit={submit}>
					<div className="flex flex-col gap-1.5">
						<label className="text-label" htmlFor={ids.name}>
							Name
						</label>
						<Input
							aria-describedby={missing.name ? ids.nameError : undefined}
							aria-invalid={missing.name || undefined}
							autoComplete="off"
							className={box}
							id={ids.name}
							maxLength={120}
							onChange={(event) => {
								setName(event.target.value);
								setMissing((prior) => ({ ...prior, name: false }));
								edited();
							}}
							ref={nameBox}
							value={name}
						/>
						{missing.name ? (
							<FieldMessage id={ids.nameError}>{NO_NAME}</FieldMessage>
						) : null}
					</div>

					{agents === undefined ? null : (
						<div className="flex flex-col gap-1.5">
							<span className="text-label" id={ids.agentLabel}>
								Invited by
							</span>
							<Popover onOpenChange={setPicking} open={picking}>
								<PopoverTrigger asChild>
									{/* the trail names the question and then the answer, as a select's does */}
									<Button
										aria-describedby={agentInvalid ? ids.agentError : undefined}
										aria-invalid={agentInvalid || undefined}
										aria-labelledby={`${ids.agentLabel} ${ids.agentValue}`}
										className={cn(box, "justify-between border-input")}
										ref={agentBox}
										type="button"
										variant="outline"
									>
										<span
											className={cn(
												"min-w-0 truncate text-ui font-regular",
												picked === undefined && "text-muted-foreground",
											)}
											id={ids.agentValue}
										>
											{picked?.name ?? PICK_AGENT}
										</span>
										<ChevronDownIcon data-icon="inline-end" />
									</Button>
								</PopoverTrigger>
								<PopoverContent
									align="start"
									aria-labelledby={ids.agentLabel}
									className="w-(--dropdown-w) gap-0 p-0"
								>
									<AgentChoiceList
										choices={agents}
										label="Invited by"
										onSelect={(agentCode) => {
											setInvitedBy(agentCode);
											setMissing((prior) => ({ ...prior, agent: false }));
											edited();
											setPicking(false);
										}}
									/>
								</PopoverContent>
							</Popover>
							{agentInvalid ? (
								<FieldMessage id={ids.agentError}>
									{missing.agent ? NO_AGENT : refusal}
								</FieldMessage>
							) : null}
						</div>
					)}

					{pressRefused ? (
						<FieldMessage id={ids.pressError}>{refusal}</FieldMessage>
					) : null}

					<DialogFooter className="flex-row items-center justify-end pt-1">
						<DialogClose asChild>
							<Button className={dismiss} type="button" variant="outline">
								Cancel
							</Button>
						</DialogClose>
						<Button
							aria-busy={saving}
							aria-describedby={pressRefused ? ids.pressError : undefined}
							aria-disabled={saving}
							className={press}
							type="submit"
						>
							{saving ? "Adding…" : "Add"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
