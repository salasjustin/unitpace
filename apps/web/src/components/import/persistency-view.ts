import type { PersistencyLine } from "@/carrier/persistency.server";

/** the order the card's rows can be read in */
export type PersistencyOrder = "name" | "rate";

export const PERSISTENCY_ORDERS: readonly {
	value: PersistencyOrder;
	label: string;
}[] = [
	{ value: "name", label: "Name (A–Z)" },
	{ value: "rate", label: "Rate (high to low)" },
];

/**
 * the rows the card draws, as indexes into the month's entries: the form's fields are registered by
 * that index, so a search or a sort only changes which are drawn and in what order, never which
 * field a box belongs to. the read arrives a to z by name; a rate sort orders by the saved rate, so
 * a row does not jump away while its box is being typed in, and an agent with no rate goes last
 */
export function persistencyRows(
	entries: readonly PersistencyLine[],
	query: string,
	order: PersistencyOrder,
): number[] {
	const needle = query.trim().toLowerCase();
	const indexes = entries.flatMap((entry, index) =>
		needle === "" || entry.name.toLowerCase().includes(needle) ? [index] : [],
	);
	if (order === "name") return indexes;
	return indexes.sort((a, b) => {
		const left = entries[a]?.rate ?? null;
		const right = entries[b]?.rate ?? null;
		if (left === null && right === null) return a - b;
		if (left === null) return 1;
		if (right === null) return -1;
		return right - left || a - b;
	});
}
