import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

/** an agent table shows this many rows until the reader asks for the rest */
export const COLLAPSED_ROWS = 3;

type MoreAgentsRowProps = {
	/** the `id` of the table whose rows this press reveals */
	tableId: string;
	/** rows past the collapsed three */
	hidden: number;
	expanded: boolean;
	onToggle: () => void;
	/** the table's column count, so the press spans the row */
	span: number;
};

/** the last body row of an agent table: opens the rows past the top three, and folds them again */
export function MoreAgentsRow({
	tableId,
	hidden,
	expanded,
	onToggle,
	span,
}: MoreAgentsRowProps) {
	return (
		<TableRow>
			<TableCell className="px-3 py-1" colSpan={span}>
				<Button
					aria-controls={tableId}
					aria-expanded={expanded}
					onClick={onToggle}
					type="button"
					variant="ghost"
				>
					{expanded ? (
						<ChevronUpIcon data-icon="inline-start" />
					) : (
						<ChevronDownIcon data-icon="inline-start" />
					)}
					<span className="text-ui">
						{expanded
							? `Show top ${COLLAPSED_ROWS}`
							: `+${hidden} more ${hidden === 1 ? "agent" : "agents"}`}
					</span>
				</Button>
			</TableCell>
		</TableRow>
	);
}
