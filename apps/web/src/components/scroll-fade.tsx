import {
	type ComponentProps,
	type UIEvent,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { cn } from "@/lib/utils";

export interface ScrollFadeProps extends ComponentProps<"div"> {
	/** the axis the region scrolls on; its start and end edges fade */
	axis?: "y" | "x";
}

interface Edges {
	start: boolean;
	end: boolean;
}

// subpixel scroll offsets leave a sliver short of the true end
const slack = 1;

function edgesWithMorePast(el: HTMLElement, axis: "y" | "x"): Edges {
	const [offset, size, visible] =
		axis === "y"
			? [el.scrollTop, el.scrollHeight, el.clientHeight]
			: [el.scrollLeft, el.scrollWidth, el.clientWidth];
	return { start: offset > slack, end: offset + visible < size - slack };
}

/** a clipped scroll region that fades an edge only while more content lies past it */
export function ScrollFade({
	axis = "y",
	className,
	onScroll,
	children,
	...props
}: ScrollFadeProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState<Edges>({ start: false, end: false });

	const measure = useCallback(() => {
		const el = ref.current;
		if (!el) return;
		const next = edgesWithMorePast(el, axis);
		setEdges((prev) =>
			prev.start === next.start && prev.end === next.end ? prev : next,
		);
	}, [axis]);

	// every render: new children can change what overflows; the observer covers a resize or a child growing on its own
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		for (const child of el.children) observer.observe(child);
		return () => observer.disconnect();
	});

	return (
		<div
			ref={ref}
			{...props}
			data-fade-start={edges.start || undefined}
			data-fade-end={edges.end || undefined}
			onScroll={(event: UIEvent<HTMLDivElement>) => {
				measure();
				onScroll?.(event);
			}}
			className={cn(
				"edge-fade",
				axis === "y"
					? "edge-fade-y overflow-y-auto"
					: "edge-fade-x overflow-x-auto",
				className,
			)}
		>
			{children}
		</div>
	);
}
