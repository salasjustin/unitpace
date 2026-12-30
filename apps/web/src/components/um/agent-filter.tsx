import { ChevronDownIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { type AgentChoice, AgentChoiceList } from "./agent-choice-list";
import { segmentHeight } from "./segmented-switch";

const WHOLE_UNIT = "Whole unit";

export interface AgentFilterProps {
	/** the unit's agents by name, as `unitAlphabet` orders them */
	choices: readonly AgentChoice[];
	/** the agent the screen is narrowed to, by code; null for the whole unit */
	value: string | null;
	onChange: (agentCode: string | null) => void;
	className?: string;
}

/** a filter bar's agent: the whole unit, or one agent searched out of it */
export function AgentFilter({
	choices,
	value,
	onChange,
	className,
}: AgentFilterProps) {
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	// a code off a stale link names no row; it still says what the screen is narrowed to
	const current =
		value === null
			? WHOLE_UNIT
			: (choices.find((choice) => choice.agentCode === value)?.name ?? value);

	return (
		<div className={cn("flex min-w-0 items-center gap-1", className)}>
			<Popover onOpenChange={setOpen} open={open}>
				<PopoverTrigger asChild>
					<Button
						aria-label={`Agent: ${current}`}
						className={cn("min-w-0", segmentHeight)}
						ref={triggerRef}
						type="button"
						variant="outline"
					>
						<span className="min-w-0 truncate text-ui">{current}</span>
						<ChevronDownIcon data-icon="inline-end" />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-(--dropdown-w) gap-0 p-0">
					<AgentChoiceList
						choices={choices}
						label="Agent"
						onSelect={(agentCode) => {
							onChange(agentCode);
							setOpen(false);
						}}
						topChoice={WHOLE_UNIT}
					/>
				</PopoverContent>
			</Popover>
			{value === null ? null : (
				// not size icon: its size-9 pins both axes, so the square comes from the height instead;
				// the hit rim also widens into the gap-1 either side, 44 both ways; last, or cn keeps the inset-x-0
				<Button
					aria-label="Show the whole unit"
					className={cn(
						"aspect-square px-0",
						segmentHeight,
						"after:-inset-x-1",
					)}
					onClick={() => {
						onChange(null);
						// the press unmounts itself; focus stays in the bar rather than falling to the page
						triggerRef.current?.focus();
					}}
					type="button"
					variant="ghost"
				>
					<XIcon aria-hidden="true" />
				</Button>
			)}
		</div>
	);
}
