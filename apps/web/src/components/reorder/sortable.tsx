import {
	type Announcements,
	type DndContextProps,
	KeyboardSensor,
	PointerSensor,
	type UniqueIdentifier,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	sortableKeyboardCoordinates,
	type useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVerticalIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** ids with the one at `from` taken out and put back at `to` */
export const reorder = (ids: string[], from: number, to: number): string[] =>
	from < 0 || to < 0 || from >= ids.length || to >= ids.length
		? ids
		: arrayMove(ids, from, to);

/** keyboard lifts with space; a pointer lifts only once it travels, so a click on the handle stays a click */
export function useReorderSensors() {
	return useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
}

/** what a screen reader hears through a drag, in the names the list shows */
export function reorderAccessibility(
	nameOf: (id: UniqueIdentifier) => string,
	placeOf: (id: UniqueIdentifier) => number,
	count: number,
): NonNullable<DndContextProps["accessibility"]> {
	const at = (id: UniqueIdentifier) =>
		`position ${placeOf(id) + 1} of ${count}`;
	const announcements: Announcements = {
		onDragStart: ({ active }) =>
			`Picked up ${nameOf(active.id)}, at ${at(active.id)}.`,
		onDragOver: ({ active, over }) =>
			over
				? `${nameOf(active.id)} is over ${at(over.id)}.`
				: `${nameOf(active.id)} is no longer over the list.`,
		onDragEnd: ({ active, over }) =>
			over
				? `${nameOf(active.id)} dropped at ${at(over.id)}.`
				: `${nameOf(active.id)} dropped where it was.`,
		onDragCancel: ({ active }) =>
			`Reorder cancelled. ${nameOf(active.id)} is back where it was.`,
	};
	return {
		announcements,
		screenReaderInstructions: {
			draggable:
				"To reorder, press space to pick up, the arrow keys to move, space again to drop, or escape to cancel.",
		},
	};
}

type Sortable = ReturnType<typeof useSortable>;

/** the list item a drag moves, drawn where the drag has it */
export function SortableItem({
	sortable,
	className,
	children,
}: {
	sortable: Pick<Sortable, "setNodeRef" | "transform" | "transition">;
	className?: string;
	children: ReactNode;
}) {
	return (
		<li
			className={className}
			ref={sortable.setNodeRef}
			style={{
				// translate, not transform: rows of different heights would be scaled into each other
				transform: CSS.Translate.toString(sortable.transform),
				transition: sortable.transition,
			}}
		>
			{children}
		</li>
	);
}

/** the one part of a row that lifts it, so its fields and presses keep working */
export function ReorderHandle({
	name,
	sortable,
	describedBy,
	busy,
	focusRef,
	className,
}: {
	name: string;
	sortable: Pick<Sortable, "attributes" | "listeners" | "setActivatorNodeRef">;
	describedBy?: string;
	busy?: boolean;
	/** for handing focus back to the handle once its row is redrawn in its new place */
	focusRef?: RefObject<HTMLButtonElement | null>;
	className?: string;
}) {
	const { attributes, listeners, setActivatorNodeRef } = sortable;
	return (
		<Button
			{...attributes}
			{...listeners}
			aria-busy={busy}
			aria-describedby={[attributes["aria-describedby"], describedBy]
				.filter(Boolean)
				.join(" ")}
			aria-label={`Reorder ${name}`}
			className={cn(
				"touch-none cursor-grab text-muted-foreground aria-disabled:opacity-(--overlay-disabled)",
				className,
			)}
			ref={(node) => {
				setActivatorNodeRef(node);
				if (focusRef) focusRef.current = node;
			}}
			type="button"
			variant="ghost"
		>
			<GripVerticalIcon />
		</Button>
	);
}
