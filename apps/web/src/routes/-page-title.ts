import { type NavItemId, navFor, navItemsOf } from "@/components/app-shell/nav";
import { unit } from "@/unit";

// the sidebar's own labels: a tab and the entry that led to it name the screen the same way
// profile is no sidebar entry, only the name chip's target, so the identity item carries its label
const labels = new Map<NavItemId, string>(
	navItemsOf([
		...navFor("um", "um").desktop,
		...navFor("leader", "agent").desktop,
		navFor("leader", "agent").identity,
	]).map((item) => [item.id, item.label]),
);

/** The browser tab for a screen inside the shell: `Production · North Unit`. */
export const pageTitle = (screen: string) => `${screen} · ${unit.name}`;

/** The tab for a screen the nav names; the root route's bare unit name if it names none. */
export function screenTitle(id: NavItemId): string {
	const label = labels.get(id);
	return label ? pageTitle(label) : unit.name;
}
