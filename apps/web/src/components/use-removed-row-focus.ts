import { useEffect, useRef } from "react";

/**
 * for a list whose rows a write can take away: when the row that last held focus is gone and focus
 * fell to the page with it, focus moves to the row now in its place, the one before it when it was
 * last, or the list's heading when none is left. each row's first button is where focus lands.
 *
 * `keys` is the rows' identity in their rendered order; each row reports `onRowFocus(key)` (react's
 * focus bubbles through a portal, so a dialog the row renders counts as the row). the heading needs
 * `tabIndex={-1}`
 */
export function useRemovedRowFocus(keys: readonly string[]) {
	const listRef = useRef<HTMLUListElement>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const focused = useRef<{ key: string; at: number } | null>(null);

	// no deps: the focus can drop on a later commit than the one that took the row, when a dialog
	// the row's press opened closes only after the re-read. passive, as `useFocusReturn` is, so a
	// closing dialog's focus trap has already let go
	useEffect(() => {
		const last = focused.current;
		if (last === null) return;
		const at = keys.indexOf(last.key);
		if (at !== -1) {
			last.at = at;
			return;
		}
		const active = document.activeElement;
		// still in the dialog that did it: its close is the commit that drops focus
		if (active?.closest('[role="dialog"],[role="alertdialog"]')) return;
		focused.current = null;
		// focus the reader moved on their own stays where they put it
		if (active !== null && active !== document.body) return;
		const landing = Math.min(last.at, keys.length - 1);
		const row = landing < 0 ? undefined : listRef.current?.children[landing];
		const press = row?.querySelector("button");
		if (press) press.focus();
		else headingRef.current?.focus();
	});

	const onRowFocus = (key: string) => {
		focused.current = { key, at: keys.indexOf(key) };
	};

	return { listRef, headingRef, onRowFocus };
}
