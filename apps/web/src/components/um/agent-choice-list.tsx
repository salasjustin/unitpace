import type { ReactNode } from "react";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import { MemberAvatar } from "./team-rows";

export interface AgentChoice {
	agentCode: string;
	name: string;
}

export interface AgentChoiceListProps {
	/** every agent on offer, name and code, already ordered */
	choices: readonly AgentChoice[];
	/** the list's own accessible name */
	label: string;
	/** a first row standing for no agent at all; choosing it gives null */
	topChoice?: string;
	onSelect: (agentCode: string | null) => void;
	/** what a row reads at its right; its agent code unless this says otherwise */
	trailing?: (agentCode: string) => ReactNode;
	/** the search field's description, e.g. a refusal drawn under the list */
	describedBy?: string;
}

/** a searched list of the unit's agents, for inside a popover: a hundred names, so it is searched rather than scrolled */
export function AgentChoiceList({
	choices,
	label,
	topChoice,
	onSelect,
	trailing = (agentCode) => agentCode,
	describedBy,
}: AgentChoiceListProps) {
	return (
		// cmdk points the input at a label of its own; without this one it has no name at all
		<Command label={label}>
			<CommandInput
				aria-describedby={describedBy}
				placeholder="Name or agent code"
			/>
			<CommandList>
				<CommandEmpty>No one matches that search.</CommandEmpty>
				<CommandGroup>
					{topChoice === undefined ? null : (
						<CommandItem onSelect={() => onSelect(null)} value={topChoice}>
							<span className="min-w-0 flex-1 truncate">{topChoice}</span>
						</CommandItem>
					)}
					{choices.map((choice) => (
						<CommandItem
							key={choice.agentCode}
							onSelect={() => onSelect(choice.agentCode)}
							// cmdk searches this string, so the code is searchable beside the name
							value={`${choice.name} ${choice.agentCode}`}
						>
							<MemberAvatar name={choice.name} />
							<span className="min-w-0 flex-1 truncate">{choice.name}</span>
							<span className="font-mono text-caption text-muted-foreground">
								{trailing(choice.agentCode)}
							</span>
						</CommandItem>
					))}
				</CommandGroup>
			</CommandList>
		</Command>
	);
}
