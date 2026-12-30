import {
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { NewAgent } from "./draft";
import { agentsAddedHeading, readFromLabel, serviceLabel } from "./format";
import {
	ListDialog,
	ListFooter,
	ListScroll,
	listCell,
	listCodeCell,
	listHeadCell,
	listHeader,
} from "./list-dialog";

const INTRO =
	"They go on Team under their name from the file, with no sign-in. Invite them properly whenever you like — the invite keeps the code.";

export interface NewAgentsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** the codes her staged files name that the roster has no row for, never empty */
	agents: NewAgent[];
	/** the staged files these rows were read off, named at the foot of the list */
	sources: string[];
}

/** the names Save is about to put on Team, for her to read before she presses it */
export function NewAgentsDialog({
	open,
	onOpenChange,
	agents,
	sources,
}: NewAgentsDialogProps) {
	return (
		<ListDialog onOpenChange={onOpenChange} open={open}>
			<DialogHeader className={listHeader}>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">{agentsAddedHeading(agents.length)}</span>
				</DialogTitle>
				<DialogDescription>
					<span className="text-subtle">{INTRO}</span>
				</DialogDescription>
			</DialogHeader>
			<ListScroll>
				<Table aria-label="Agents that will be added to Team">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={listHeadCell}>Name</TableHead>
							<TableHead className={listHeadCell}>Agent code</TableHead>
							<TableHead className={cn(listHeadCell, "text-right")}>
								Service
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{agents.map((agent) => (
							<TableRow key={agent.agentCode}>
								<TableCell className={listCell}>{agent.name}</TableCell>
								<TableCell className={listCodeCell}>
									{agent.agentCode}
								</TableCell>
								<TableCell className={cn(listCell, "text-right")}>
									<span className="text-note text-muted-foreground">
										{serviceLabel(agent.service)}
									</span>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</ListScroll>
			<ListFooter note={readFromLabel(sources)} />
		</ListDialog>
	);
}
