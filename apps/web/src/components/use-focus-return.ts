import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * for a dialog opened with no `DialogTrigger`: radix hands focus back to a trigger it never
 * had, so it falls to the page. this remembers what held focus as `open` turns on, and returns it
 * there as `open` turns off, while that element is still on the page
 */
export function useFocusReturn(open: boolean) {
	const opener = useRef<HTMLElement | null>(null);
	// a layout effect: it reads the opener before radix's own focus effect moves into the dialog
	useLayoutEffect(() => {
		if (
			open &&
			opener.current === null &&
			document.activeElement instanceof HTMLElement
		)
			opener.current = document.activeElement;
	}, [open]);
	// a passive effect: until radix's own passive effect lifts the trap, a content still on the page
	// (closing under an exit animation) pulls focus straight back inside
	useEffect(() => {
		if (open) return;
		const back = opener.current;
		opener.current = null;
		if (back?.isConnected) back.focus();
	}, [open]);
}
