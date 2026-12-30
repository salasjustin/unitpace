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
import type { NewProduct } from "./draft";
import { productsAddedHeading, pullRowCount, readFromLabel } from "./format";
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
	"The file sells these under codes Plans has no plan for. Saving adds them, and this pull's sales of them count from that moment.";

export interface NewProductsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** the contract type codes the staged NAP sells that the plan catalogue has no plan for */
	products: NewProduct[];
	/** the staged files these rows were read off, named at the foot of the list */
	sources: string[];
}

/** the plans Save is about to create, for her to read before she presses it */
export function NewProductsDialog({
	open,
	onOpenChange,
	products,
	sources,
}: NewProductsDialogProps) {
	return (
		<ListDialog onOpenChange={onOpenChange} open={open}>
			<DialogHeader className={listHeader}>
				<DialogTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="text-h4">
						{productsAddedHeading(products.length)}
					</span>
				</DialogTitle>
				<DialogDescription>
					<span className="text-subtle">{INTRO}</span>
				</DialogDescription>
			</DialogHeader>
			<ListScroll>
				<Table aria-label="Products that will be added to Plans">
					<TableHeader className="bg-(--surface-muted) text-caption">
						<TableRow>
							<TableHead className={listHeadCell}>Product code</TableHead>
							<TableHead className={listHeadCell}>Plan</TableHead>
							<TableHead className={cn(listHeadCell, "text-right")}>
								Rows
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{products.map((product) => (
							<TableRow key={product.contractTypeCode}>
								<TableCell className={listCodeCell}>
									{product.contractTypeCode}
								</TableCell>
								<TableCell className={listCell}>{product.fullName}</TableCell>
								<TableCell className={cn(listCell, "text-right tabular-nums")}>
									<span className="text-note text-muted-foreground">
										{pullRowCount(product.rowsInPull)}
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
