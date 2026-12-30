import { type ReactNode, useId, useState } from "react";
import { FieldMessage } from "@/components/form/field-message";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { type AgentChoice, AgentChoiceList } from "./agent-choice-list";

export type UplineChoice = AgentChoice;

/** what `onChoose` gives back: a refusal, drawn under the list and holding it open, or null to close it */
type Chosen = Promise<string | null> | string | null;

interface PickerBase {
	/** every agent the person could hang under, name and code, already ordered */
	choices: UplineChoice[];
	/** the control that opens the list */
	trigger: ReactNode;
	/** the list's own accessible name */
	label: string;
}

export type UplinePickerProps = PickerBase &
	(
		| {
				/** the row for the top of the unit, where hanging under nobody is a choice */
				topChoice: string;
				onChoose: (agentCode: string | null) => Chosen;
		  }
		| { topChoice?: undefined; onChoose: (agentCode: string) => Chosen }
	);

type Picking =
	| { kind: "idle" }
	| { kind: "choosing"; agentCode: string | null }
	| { kind: "refused"; message: string };

const unsaved = "The change didn't save. Try again.";

/** who somebody hangs under: a hundred names, so the list is searched rather than scrolled */
export function UplinePicker(props: UplinePickerProps) {
	const { choices, trigger, label, topChoice } = props;
	// the top row is drawn only with topChoice, and that is the branch whose onChoose takes null
	const onChoose = props.onChoose as (agentCode: string | null) => Chosen;
	const [open, setOpen] = useState(false);
	const [picking, setPicking] = useState<Picking>({ kind: "idle" });
	const errorId = useId();

	const choose = async (agentCode: string | null) => {
		if (picking.kind === "choosing") return;
		setPicking({ kind: "choosing", agentCode });
		try {
			const message = await onChoose(agentCode);
			if (message) {
				setPicking({ kind: "refused", message });
				return;
			}
			setPicking({ kind: "idle" });
			setOpen(false);
		} catch {
			setPicking({ kind: "refused", message: unsaved });
		}
	};

	const isChoosing = (agentCode: string) =>
		picking.kind === "choosing" && picking.agentCode === agentCode;

	return (
		<Popover
			onOpenChange={(next) => {
				setOpen(next);
				// a refusal answers the press that earned it; the next opening starts clean
				if (!next) setPicking({ kind: "idle" });
			}}
			open={open}
		>
			<PopoverTrigger asChild>{trigger}</PopoverTrigger>
			<PopoverContent align="start" className="w-(--dropdown-w) gap-0 p-0">
				<AgentChoiceList
					choices={choices}
					describedBy={picking.kind === "refused" ? errorId : undefined}
					label={label}
					onSelect={choose}
					topChoice={topChoice}
					trailing={(agentCode) =>
						isChoosing(agentCode) ? "Moving…" : agentCode
					}
				/>
				<div className="not-empty:px-2 not-empty:pb-2" role="alert">
					{picking.kind === "refused" ? (
						<FieldMessage id={errorId}>{picking.message}</FieldMessage>
					) : null}
				</div>
			</PopoverContent>
		</Popover>
	);
}
