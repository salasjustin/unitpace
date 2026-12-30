import { screen, within } from "@testing-library/react";

const METALS = ["text-rank-gold", "text-rank-silver", "text-rank-bronze"];

/**
 * the crown drawn in an agent's row: the place it reads to a screen reader and the metal it wears,
 * or null where the row carries none. one reader for both boards, as they draw one crown
 */
export function crownIn(name: string) {
	const worn = within(rowOf(name)).queryByText(/^[1-3](st|nd|rd)$/);
	return worn === null
		? null
		: {
				reads: worn.textContent,
				metal: METALS.find((metal) =>
					worn.parentElement?.classList.contains(metal),
				),
			};
}

/**
 * an agent's cell read straight through, the crown's sr-only place included: pins where the crown
 * sits against the name rather than only that one is drawn
 */
export function cellReading(name: string) {
	const [agent] = within(rowOf(name)).getAllByRole("cell");
	return agent?.textContent ?? null;
}

const rowOf = (name: string) =>
	screen.getByRole("row", { name: new RegExp(name) });
